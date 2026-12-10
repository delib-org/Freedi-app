/**
 * Research Mode, end to end: the ten-step scenario of the plan (section 6.3)
 * through the real Sign API and the real Cloud Function, on the emulators.
 *
 * Terminal 1: npm run build in functions, then the emulators with
 *   firebase emulators:start -c firebase.solo.json --project freedi-test --only firestore,auth,functions
 * Terminal 2, in apps/sign:
 *   FIREBASE_PROJECT_ID=freedi-test USE_FIREBASE_EMULATOR=true \
 *   FIRESTORE_EMULATOR_HOST=127.0.0.1:8101 FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9119 npx next dev -p 3092
 * Terminal 3, in apps/sign: node scripts/research-mode-e2e.mjs
 *
 * The scenario fixes each argument's force and severity, so after the scorer has
 * run, the script puts those numbers in place of the scorer's.
 */
import assert from 'node:assert/strict';

process.env.FIRESTORE_EMULATOR_HOST ??= '127.0.0.1:8101';
process.env.FIREBASE_AUTH_EMULATOR_HOST ??= '127.0.0.1:9119';
const { initializeApp } = await import('firebase-admin/app');
const { getFirestore } = await import('firebase-admin/firestore');

const BASE = process.env.SIGN_URL ?? 'http://localhost:3092';
const PROJECT = 'freedi-test';
const TOLERANCE = 0.01;
const TIMEOUT_MS = 90_000;
initializeApp({ projectId: PROJECT });
const db = getFirestore();
const run = Date.now();
const DOC = `doc-${run}`;
const A = `par-${run}`;
const RESEARCHERS = ['r1', 'r2', 'r3', 'r4', 'r5'];

const startedAt = Date.now();
async function signUp(name) {
  const url = `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo`;
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: `${name}-${run}@example.com`, password: 'password', displayName: name, returnSecureToken: true }),
  });
  const { idToken, localId } = await response.json();

  return { token: idToken, uid: localId };
}

const people = Object.fromEntries(
  await Promise.all(['author', ...RESEARCHERS].map(async (name) => [name, await signUp(name)])),
);

async function api(who, method, path, body, expected = 200) {
  const response = await fetch(`${BASE}${path}`, {
    method,
    headers: { 'content-type': 'application/json', ...(who && { authorization: `Bearer ${people[who].token}` }) },
    ...(body && { body: JSON.stringify(body) }),
  });
  const result = await response.json();
  assert.equal(response.status, expected, `${method} ${path}: ${response.status} ${JSON.stringify(result)}`);

  return result;
}

async function until(what, check) {
  const deadline = Date.now() + TIMEOUT_MS;
  let last;
  while (Date.now() < deadline) {
    last = await check();
    if (last.ok) return last.value;
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error(`${what}: ${JSON.stringify(last.value)}`);
}

const scoreOf = async (id) => (await db.doc(`statements/${id}`).get()).data()?.researchScore;

async function expectScore(step, id, expected) {
  await until(`step ${step}`, async () => {
    const score = await scoreOf(id);
    const ok = Boolean(score) && Object.entries(expected).every(([key, value]) => Math.abs(score[key] - value) <= TOLERANCE + 1e-9);

    return { ok, value: { expected, score } };
  });
  console.info(`step ${step}: ok`, JSON.stringify(expected));
}

const verdicts = [];
async function argue(parentId, dialecticType, text, { force = 0, severity }) {
  const { argumentId } = await api('author', 'POST', '/api/research/arguments', { parentId, dialecticType, text });
  const ref = db.doc(`statements/${argumentId}`);
  const scored = await until(`scoring ${text}`, async () => {
    const value = (await ref.get()).data();

    return { ok: ['scored', 'fallback'].includes(value.evidenceStatus), value };
  });
  verdicts.push(`${scored.evidenceStatus}: ${text} (force ${scored.researchValidity.force}, severity ${scored.researchValidity.severity})`);
  await ref.update({
    relation: dialecticType === 'critique' ? 'falsify' : 'corroborate',
    'researchValidity.force': force,
    'researchValidity.severity': severity,
  });

  return argumentId;
}
async function endorse(argumentId, count) {
  for (const who of RESEARCHERS.slice(0, count)) {
    await api(who, 'POST', `/api/research/arguments/${argumentId}/examination`, { vote: 'endorse' });
  }
}
async function evaluate(wordingId, values) {
  for (const [index, value] of values.entries()) {
    await api(RESEARCHERS[index], 'POST', `/api/suggestion-evaluations/${wordingId}`, { evaluation: value });
  }
}

// --- a document, as Sign stores it, with the mode off ---------------------------
const creator = { uid: people.author.uid, displayName: 'author', email: '', photoURL: '', isAnonymous: false };
const common = { creatorId: creator.uid, creator, createdAt: run, lastUpdate: run, consensus: 0, hide: false, topParentId: DOC };
await db.doc(`statements/${DOC}`).set({ ...common, statementId: DOC, statement: 'Test document', statementType: 'document', parentId: 'top', parents: [], signSettings: { isPublic: true } });
await db.doc(`statements/${A}`).set({ ...common, statementId: A, statement: 'All data will be shared within six months.', statementType: 'paragraph', parentId: DOC, parents: [DOC], doc: { isDoc: true, order: 0, isOfficialParagraph: true, paragraphType: 'paragraph' } });

// --- off: nothing answers, nothing is written ----------------------------------
await api('r1', 'POST', '/api/research/arguments', { parentId: A, dialecticType: 'critique', text: 'Too early' }, 404);
await api('r1', 'GET', `/api/research/wordings/${A}`, undefined, 404);
await api('r1', 'POST', `/api/suggestion-evaluations/${A}`, { evaluation: 1 });
await new Promise((resolve) => setTimeout(resolve, 3000));
assert.equal(await scoreOf(A), undefined, 'a score was written with the mode off');
console.info('off: ok');

await api('author', 'PUT', `/api/admin/settings/${DOC}`, { researchMode: true });
// The evaluation above was cast with the mode off: it does not count.
await expectScore('0 (turned on)', A, { mean: 0.5, evaluation: 0 });

// --- the scenario --------------------------------------------------------------
await evaluate(A, [1, 1, 1, 1, -1]);
await expectScore(1, A, { mean: 0.5, evaluation: 0.5 });

const k1 = await argue(A, 'critique', 'k1: six months is too short for interview data.', { force: 0.8, severity: 0.4 });
await expectScore(2, A, { mean: 0.5, pendingCount: 1 });

await argue(k1, 'strengthen', 's1: anonymising interviews took us a year last time.', { severity: 0.15 });
await endorse(k1, 3);
await expectScore(3, A, { mean: 0.31, pendingCount: 1 });

const k2 = await argue(k1, 'critique', 'k2: the text allows an extension on request.', { force: 0.7, severity: 0.3 });
await expectScore(4, A, { mean: 0.31, pendingCount: 2 });

const k3 = await argue(k2, 'critique', 'k3: no extension is mentioned anywhere in it.', { force: 0.8, severity: 0.4 });
await endorse(k3, 2);
// k2 is examined through k3; only s1 still waits.
await expectScore(5, A, { mean: 0.3, pendingCount: 1 });

const { suggestion } = await api('author', 'POST', `/api/suggestions/${A}`, { suggestedContent: 'Data will be shared within twelve months.', documentId: DOC, originalContent: 'x' });
const B = suggestion.suggestionId;
await evaluate(B, [1, 1, 1]);
await expectScore(6, B, { mean: 0.5 });

const k4 = await argue(B, 'critique', 'k4: twelve months is longer than the funder allows.', { force: 0.5, severity: 0.3 });
await expectScore(7, B, { mean: 0.5, pendingCount: 1 });

const k5 = await argue(k4, 'critique', 'k5: the funder allows twenty-four months.', { force: 0.8, severity: 0.4 });
await endorse(k5, 3);
await expectScore(8, B, { mean: 0.59 });

const s2 = await argue(B, 'strengthen', 's2: two earlier projects met twelve months.', { severity: 0.25 });
await endorse(s2, 2);
await expectScore(9, B, { mean: 0.64 });

await evaluate(A, [-1, -1, 1, -1, -1]);
await evaluate(B, [1, 1, 1, 1, 1]);
await expectScore(10, A, { mean: 0.3, evaluation: -0.5, combined: -0.5, ciLow: 0.1, ciHigh: 0.53 });
await expectScore(10, B, { mean: 0.64, evaluation: 0.83, combined: 0.53, ciLow: 0.37, ciHigh: 0.87 });

// --- the rest of the API ---------------------------------------------------------
await api('author', 'POST', `/api/research/arguments/${k1}/examination`, { vote: 'endorse' }, 403);
await api(null, 'POST', `/api/research/arguments/${k1}/examination`, { vote: 'endorse' }, 401);
await api('author', 'PUT', `/api/research/arguments/${k1}`, { text: 'other words' }, 409);
await api('r1', 'DELETE', `/api/research/arguments/${k1}`, undefined, 403);
const view = await api('r1', 'GET', `/api/research/wordings/${A}`);
assert.equal(view.arguments.length, 4);
assert.equal(view.arguments.find(({ argumentId }) => argumentId === k1).endorsements, 3);

await api('r1', 'DELETE', `/api/research/arguments/${k3}/examination`);
await api('r2', 'DELETE', `/api/research/arguments/${k3}/examination`);
await expectScore('withdrawn', A, { mean: 0.31 });
await api('author', 'DELETE', `/api/research/arguments/${k1}`);
await expectScore('k1 deleted by an admin', A, { mean: 0.5, pendingCount: 0 });

await api('author', 'PUT', `/api/admin/settings/${DOC}`, { researchModeAdvanced: { refutationWeight: 8 } });
await until('heavier weight', async () => {
  const score = await scoreOf(B);

  return { ok: score.mean > 0.66, value: score };
});
console.info('weight change re-scores: ok');

// --- replacing the text --------------------------------------------------------------
await api('author', 'PUT', `/api/admin/settings/${DOC}`, { researchModeAdvanced: { refutationWeight: 4, closureThreshold: 0.6 } });
const stateRef = db.doc(`researchReplacements/${A}`);
const replacementIs = (what, isRight) => until(what, async () => {
  const value = (await stateRef.get()).data();

  return { ok: Boolean(value) && isRight(value), value };
});
const replace = (expected) => api('author', 'POST', `/api/research/paragraphs/${A}/replacement`, { wordingId: B }, expected);
await replacementIs('B leads', (s) => s.candidateId === B && s.blocks.length === 0 && s.runningSince > 0 && JSON.parse(s.conditions).closureThreshold === 0.6);
await replace(409);
console.info('waiting period: ok');
await stateRef.update({ accruedMs: 8 * 24 * 3600 * 1000 });
const k6 = await argue(A, 'critique', 'k6: a new critique of the old text.', { force: 0.5, severity: 0.2 });
await replacementIs('paused', (s) => s.blocks.includes('waitingCurrent') && s.runningSince === null && s.accruedMs > 0);
await replace(409);
await endorse(k6, 1);
await replacementIs('goes on', (s) => s.blocks.length === 0 && s.accruedMs > 0);
console.info('pause and continue: ok');
await until('replace', async () => {
  const response = await fetch(`${BASE}/api/research/paragraphs/${A}/replacement`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${people.author.token}` }, body: JSON.stringify({ wordingId: B }) });

  return { ok: response.status === 200, value: await response.json() };
});
const replaced = (await db.doc(`statements/${A}`).get()).data();
assert.equal(replaced.statement, 'Data will be shared within twelve months.');
assert.equal((await db.doc(`statements/history_1_${A}`).get()).data().statement, 'All data will be shared within six months.');
await replacementIs('starts again', (s) => s.currentId === B && s.candidateId === null);
const whole = await api('r1', 'GET', `/api/research/documents/${DOC}`);
assert.deepEqual(whole.wordings.map(({ wordingId, isCurrent }) => [wordingId, isCurrent]), [[B, true]]);
assert.equal(whole.earlier[0].wordingId, A);
await api('r1', 'POST', '/api/research/arguments', { parentId: A, dialecticType: 'critique', text: 'Too late' }, 409);
await api('author', 'POST', `/api/suggestions/${A}`, { suggestedContent: 'Data will be shared within nine months.', documentId: DOC, originalContent: 'x', improvesOn: B });
await replacementIs('new proposal seen', (s) => s.newestProposalAt > 0);
console.info('replacement: ok');

// A person leaves: the document keeps its text, without the name
const manage = (body, expected) => api('author', 'POST', `/api/admin/data-management/${DOC}`, body, expected);
await manage({ action: 'deleteStatement', statementId: B }, 409);
// Not the document's creator, whose paragraphs would go with them
await db.doc(`statements/${B}`).update({ creatorId: 'leaver' });
const { batchId } = await manage({ action: 'purgeUser', targetUserId: 'leaver' });
const kept = (await db.doc(`statements/${B}`).get()).data();
assert.equal(kept?.creatorId, 'removed');
assert.equal((await db.doc(`statements/${A}`).get()).data().researchCurrentWordingId, B);
await manage({ action: 'restore', batchId });
assert.equal((await db.doc(`statements/${B}`).get()).data().creatorId, 'leaver');
console.info('a person leaves and returns: ok');

// Changed while the mode was off: the new words start untested
await until('no job left', async () => {
  const { size } = await db.collection('researchModeJobs').where('requestedAt', '>', startedAt).get();

  return { ok: size === 0, value: size };
});
const setMode = (researchMode) => api('author', 'PUT', `/api/admin/settings/${DOC}`, { researchMode });
await setMode(false);
await db.doc(`statements/${A}`).update({ statement: 'Words from outside the mode.' });
await setMode(true);
await replacementIs('starts again after an outside change', (s) => s.currentText === 'Words from outside the mode.' && s.currentId !== B);
const after = await api('r1', 'GET', `/api/research/documents/${DOC}`);
const now = after.wordings.find(({ isCurrent }) => isCurrent);
assert.equal(now.text, 'Words from outside the mode.');
assert.equal(now.score.mean, 0.5);
assert.deepEqual(after.earlier.map(({ wordingId }) => wordingId).sort(), [A, B].sort());
await api('r4', 'POST', `/api/suggestion-evaluations/${now.wordingId}`, { evaluation: 1 });
await until('the new text is scored', async () => {
  const score = await scoreOf(now.wordingId);

  return { ok: score.combined !== 0, value: score };
});
console.info('changed outside the mode: ok');

// Email: queued for followers only while the mode is on
const queued = async () => (await db.collection('notificationQueue').where('statementId', '==', DOC).get()).docs.map((doc) => doc.data());
const before = await queued();
assert.ok(before.every(({ triggerType }) => triggerType === 'research_digest'));
assert.equal((await api('r1', 'GET', `/api/research/documents/${DOC}`)).following, 'none');
await api('r1', 'PUT', `/api/research/documents/${DOC}/following`, { frequency: 'instant', language: 'he' });
await api('r2', 'POST', '/api/research/arguments', { parentId: now.wordingId, dialecticType: 'critique', text: 'Says nothing' });
const instant = (await queued()).find(({ userId }) => userId === people.r1.uid);
assert.equal(instant.triggerType, 'research_update');
assert.ok(instant.unsubscribeUrl);
await api(null, 'GET', `/api/research/documents/${DOC}`);
const stopUrl = new URL(instant.unsubscribeUrl);
assert.equal((await fetch(`${BASE}${stopUrl.pathname}${stopUrl.search}`, { method: 'POST' })).status, 200);
assert.equal((await api('r1', 'GET', `/api/research/documents/${DOC}`)).following, 'none');
console.info('email: ok');

await api('author', 'PUT', `/api/admin/settings/${DOC}`, { researchMode: false });
const emailsBefore = (await queued()).length;
await api('r3', 'POST', `/api/suggestions/${A}`, { suggestedContent: 'With the mode off.', documentId: DOC, originalContent: 'x' });
assert.equal((await queued()).filter(({ triggerType }) => triggerType.startsWith('research')).length, emailsBefore);
await api('r1', 'GET', `/api/research/wordings/${A}`, undefined, 404);
assert.ok((await db.doc(`statements/${k1}`).get()).exists, 'turning off deleted something');
const jobsBefore = JSON.stringify(await scoreOf(B));
await api('r5', 'POST', `/api/suggestion-evaluations/${B}`, { evaluation: -1 });
await new Promise((resolve) => setTimeout(resolve, 3000));
assert.equal(JSON.stringify(await scoreOf(B)), jobsBefore, 'a score changed with the mode off');
console.info('off again: ok\n');
console.info(verdicts.join('\n'));
