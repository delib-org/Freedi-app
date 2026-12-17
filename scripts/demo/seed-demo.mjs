// Seeds the demo scenario into the demo emulators (firebase.demo.json): Tal as system admin,
// a stand-in system admin, and a teacher with a full Class library. Emulator only.
//
//   npm run demo:seed
//
// The owner (you) is read from `git config user.email` / `user.name`, so no personal
// details live in the repo. The owner gets a Google provider, so the emulator's
// "Continue with Google" popup lists them and signing in lands on the same uid.
import { execSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';

const PROJECT_ID = 'freedi-test';
const PORTS = { auth: 9109, firestore: 8091, functions: 5011 };
const TEACHER_UID = 'teacher-demo';
const STANDIN_ADMIN_UID = 'sysadmin-demo';

process.env.FIRESTORE_EMULATOR_HOST = `localhost:${PORTS.firestore}`;
process.env.FIREBASE_AUTH_EMULATOR_HOST = `localhost:${PORTS.auth}`;
process.env.GCLOUD_PROJECT = PROJECT_ID;

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const app = getApps()[0] ?? initializeApp({ projectId: PROJECT_ID });
const auth = getAuth(app);
const db = getFirestore(app);

function gitConfig(key) {
	try {
		return execSync(`git config ${key}`, { cwd: root, encoding: 'utf8' }).trim();
	} catch {
		return '';
	}
}

/** A stable uid from the email, so every demo run gives the owner the same account. */
function uidFromEmail(email) {
	return `owner-${email.split('@')[0].replace(/[^a-z0-9]/gi, '-').toLowerCase()}`;
}

/**
 * The Google account for `email`. An account that already exists (e.g. made by signing in
 * through the popup) is kept, and its uid wins; otherwise one is made with `uid`.
 */
async function upsertGoogleUser({ uid, email, displayName }) {
	const existing = await auth.getUserByEmail(email).catch(() => null);
	if (existing) return { uid: existing.uid, email, displayName: existing.displayName ?? displayName };
	await auth.deleteUser(uid).catch(() => undefined);
	const result = await auth.importUsers([
		{
			uid,
			email,
			emailVerified: true,
			displayName,
			providerData: [{ providerId: 'google.com', uid: `google-${uid}`, email, displayName }],
		},
	]);
	if (result.failureCount > 0) throw new Error(`could not create ${uid}: ${result.errors[0].error.message}`);

	return { uid, email, displayName };
}

async function makeSystemAdmin({ uid, email, displayName }) {
	const now = Date.now();
	await db.doc(`usersV2/${uid}`).set(
		{ uid, email, displayName, systemAdmin: true, createdAt: now, lastUpdate: now },
		{ merge: true },
	);
}

async function main() {
	const email = gitConfig('user.email');
	const displayName = gitConfig('user.name') || 'Owner';
	if (!email) throw new Error('git config user.email is empty: cannot tell who the owner is');

	const owner = await upsertGoogleUser({ uid: uidFromEmail(email), email, displayName });
	await makeSystemAdmin(owner);

	const standIn = await upsertGoogleUser({
		uid: STANDIN_ADMIN_UID,
		email: `${STANDIN_ADMIN_UID}@example.test`,
		displayName: 'מנהל מערכת',
	});
	await makeSystemAdmin(standIn);

	// The library seed makes new lessons every run, so a second run would double them.
	const teacherHasLibrary = !(
		await db.collection('statements').where('creatorId', '==', TEACHER_UID).limit(1).get()
	).empty;
	if (teacherHasLibrary) {
		console.info(`${TEACHER_UID} already has a library: not seeding it again`);
		console.info(JSON.stringify({ systemAdmin: owner.uid, standInAdmin: standIn.uid, teacher: TEACHER_UID }));

		return;
	}

	const seed = spawnSync(
		'node',
		[path.join(root, 'apps/join-class/scripts/seed-teacher-home.mjs'), `--uid=${TEACHER_UID}`],
		{
			cwd: root,
			stdio: 'inherit',
			env: { ...process.env, AGORA_FUNCTIONS_HOST: `http://localhost:${PORTS.functions}` },
		},
	);
	if (seed.status !== 0) throw new Error('seeding the teacher library failed');

	console.info(JSON.stringify({ systemAdmin: owner.uid, standInAdmin: standIn.uid, teacher: TEACHER_UID }));
}

main()
	.then(() => process.exit(0))
	.catch((error) => {
		console.error(`demo seed failed: ${error.message}`);
		process.exit(1);
	});
