// Helpers shared by the Studio backend e2e scripts: Auth / Firestore / Functions
// emulator calls and the PASS / FAIL ledger.
//
// Ports come from the environment, defaulting to the SOLO suite
// (firebase.solo.json; env/ports.solo.sh): auth 9119 · firestore 8101 ·
// functions 5021. `npm run solo -- node apps/studio/scripts/e2e-backend.mjs`
// exports the same values. Never point this at the default suite (9099/8081/5001).
//
//   FIREBASE_AUTH_EMULATOR_HOST   host:port   (default 127.0.0.1:9119)
//   FIRESTORE_EMULATOR_HOST       host:port   (default 127.0.0.1:8101)
//   FUNCTIONS_EMULATOR_HOST       host:port   (default 127.0.0.1:5021; falls back to AGORA_FUNCTIONS_HOST)
//   GCLOUD_PROJECT                project id  (default freedi-test)

export const PROJECT = process.env.GCLOUD_PROJECT || 'freedi-test';
export const REGION = 'me-west1';

/** `host:port` or `http://host:port` → `http://127.0.0.1:port` (IPv4: the emulators do not listen on ::1). */
function baseUrl(raw, fallback) {
	const value = (raw || fallback).replace(/^https?:\/\//, '').replace(/\/$/, '');

	return `http://${value.replace(/^localhost/, '127.0.0.1')}`;
}

export const AUTH = baseUrl(process.env.FIREBASE_AUTH_EMULATOR_HOST, '127.0.0.1:9119');
export const FS = baseUrl(process.env.FIRESTORE_EMULATOR_HOST, '127.0.0.1:8101');
export const FN = `${baseUrl(
	process.env.FUNCTIONS_EMULATOR_HOST || process.env.AGORA_FUNCTIONS_HOST,
	'127.0.0.1:5021',
)}/${PROJECT}/${REGION}`;
const REGION_DOCS = `${FS}/v1/projects/${PROJECT}/databases/(default)/documents`;

// ── Ledger ──────────────────────────────────────────────────────────────────

const results = [];

export function check(name, ok, detail = '') {
	results.push({ name, ok, detail });
	console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`);
}

/** Prints the tally and returns the number of failures. */
export function summarize(label = '') {
	const failed = results.filter((r) => !r.ok);
	console.log(`\n${results.length - failed.length}/${results.length} ${label}checks passed`);

	return failed.length;
}

// ── Auth ────────────────────────────────────────────────────────────────────

export async function signUp(email) {
	const r = await fetch(`${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake`, {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify({ email, password: 'passw0rd!', returnSecureToken: true }),
	});
	const j = await r.json();
	if (!j.idToken) throw new Error('signUp failed: ' + JSON.stringify(j));

	return { uid: j.localId, idToken: j.idToken, email };
}

// ── Firestore (owner-bypass: rules ignored) ────────────────────────────────

function toFsValue(v) {
	if (v === null) return { nullValue: null };
	if (typeof v === 'boolean') return { booleanValue: v };
	if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
	if (typeof v === 'string') return { stringValue: v };
	if (Array.isArray(v)) return { arrayValue: { values: v.map(toFsValue) } };

	return { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, toFsValue(x)])) } };
}

function fromFsValue(v) {
	if ('stringValue' in v) return v.stringValue;
	if ('integerValue' in v) return Number(v.integerValue);
	if ('doubleValue' in v) return v.doubleValue;
	if ('booleanValue' in v) return v.booleanValue;
	if ('nullValue' in v) return null;
	if ('arrayValue' in v) return (v.arrayValue.values || []).map(fromFsValue);
	if ('mapValue' in v) return Object.fromEntries(Object.entries(v.mapValue.fields || {}).map(([k, x]) => [k, fromFsValue(x)]));

	return undefined;
}

export async function fsSet(path, data) {
	const r = await fetch(`${REGION_DOCS}/${path}`, {
		method: 'PATCH',
		headers: { 'content-type': 'application/json', authorization: 'Bearer owner' },
		body: JSON.stringify({ fields: Object.fromEntries(Object.entries(data).map(([k, v]) => [k, toFsValue(v)])) }),
	});
	if (!r.ok) throw new Error(`fsSet ${path}: ${r.status} ${await r.text()}`);
}

export async function fsGet(path) {
	const r = await fetch(`${REGION_DOCS}/${path}`, { headers: { authorization: 'Bearer owner' } });
	if (r.status === 404) return null;
	const j = await r.json();

	return Object.fromEntries(Object.entries(j.fields || {}).map(([k, v]) => [k, fromFsValue(v)]));
}

export async function fsList(collection, filterFn) {
	const r = await fetch(`${REGION_DOCS}:runQuery`, {
		method: 'POST',
		headers: { 'content-type': 'application/json', authorization: 'Bearer owner' },
		body: JSON.stringify({ structuredQuery: { from: [{ collectionId: collection }] } }),
	});
	const rows = await r.json();
	const docs = rows
		.filter((x) => x.document)
		.map((x) => ({
			id: x.document.name.split('/').pop(),
			...Object.fromEntries(Object.entries(x.document.fields || {}).map(([k, v]) => [k, fromFsValue(v)])),
		}));

	return filterFn ? docs.filter(filterFn) : docs;
}

// ── Callables ───────────────────────────────────────────────────────────────

/** Calls a callable; rejects with `.code` (e.g. PERMISSION_DENIED) and `.details`. */
export async function call(name, idToken, data) {
	const r = await fetch(`${FN}/${name}`, {
		method: 'POST',
		headers: { 'content-type': 'application/json', authorization: `Bearer ${idToken}` },
		body: JSON.stringify({ data }),
	});
	const j = await r.json();
	if (j.error) {
		throw Object.assign(new Error(`${name}: ${j.error.status} ${j.error.message}`), {
			code: j.error.status,
			details: j.error.details,
		});
	}

	return j.result;
}

/** Runs a callable that must be refused; resolves to the error (or null when it was NOT refused). */
export async function refused(name, idToken, data) {
	try {
		await call(name, idToken, data);

		return null;
	} catch (error) {
		return error;
	}
}

export const sleep = (ms) => new Promise((res) => setTimeout(res, ms));

export async function waitFor(fn, { tries = 90, delay = 500 } = {}) {
	for (let i = 0; i < tries; i++) {
		const v = await fn();
		if (v) return v;
		await sleep(delay);
	}

	return null;
}
