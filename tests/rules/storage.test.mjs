import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, setDoc } from 'firebase/firestore';
import { deleteObject, getBytes, getDownloadURL, listAll, ref, uploadBytes } from 'firebase/storage';
import { FIRESTORE_PORT, seed } from './helpers.mjs';

/**
 * storage.rules calls into Firestore, so these need BOTH emulators, started
 * together. Set STORAGE_EMULATOR_PORT to run them; without it the suite is
 * skipped, because `npm run test:rules:exec` only starts Firestore.
 */
const STORAGE_PORT = process.env.STORAGE_EMULATOR_PORT;
const HOST = '127.0.0.1';
// The Storage emulator answers firestore.get()/exists() from the project the
// emulators were STARTED with, so this must be that project. With a non-demo
// id every upload under these rules was denied, so it must be a `demo-` one.
// Start them with: firebase emulators:start --project demo-freedi-rules-storage
const STORAGE_PROJECT_ID = process.env.STORAGE_EMULATOR_PROJECT ?? 'demo-freedi-rules-storage';
// The emulator's bucket outlives a run, and these rules refuse to replace an
// object, so a test that expects a fresh upload needs a name no run has used.
const RUN = Date.now();
const BYTES = new Uint8Array([1, 2, 3, 4]);
const PNG = { contentType: 'image/png' };
const WEBP = { contentType: 'image/webp' };
const SVG = { contentType: 'image/svg+xml' };
const VIDEO = { contentType: 'video/mp4' };
const PDF = { contentType: 'application/pdf' };

const ME = 'user-me';
const ANON = 'anon-visitor';
const TEACHER = 'teacher-owner';
const OTHER_TEACHER = 'teacher-other';
const SIGN_OWNER = 'sign-owner';
const SIGN_ADMIN = 'sign-admin';
const SIGN_VIEWER = 'sign-viewer';
const STATEMENT_ADMIN = 'statement-admin';
const STATEMENT = 'statement-1';
const SIGN_DOC = 'sign-doc-1';
const PACKAGE = 'topic-package-1';
const TABLES_HOST = 'tables-host';
const TABLES_SESSION = 'tables-session-1';
const ORG = 'org-1';
const ORG_OWNER = 'org-owner';
const ORG_ADMIN = 'org-admin';
const ORG_VIEWER = 'org-viewer';
const ORG_STRANGER = 'org-stranger';
const PROCESS = 'process-1';

describe('storage.rules', { skip: STORAGE_PORT ? false : 'STORAGE_EMULATOR_PORT is not set' }, () => {
	let env;

	before(async () => {
		env = await initializeTestEnvironment({
			projectId: STORAGE_PROJECT_ID,
			firestore: {
				rules: readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8'),
				host: HOST,
				port: FIRESTORE_PORT,
			},
			storage: {
				rules: readFileSync(new URL('../../storage.rules', import.meta.url), 'utf8'),
				host: HOST,
				port: Number(STORAGE_PORT),
			},
		});
		await env.clearStorage();
		await env.clearFirestore();
		await seed(env, async (db) => {
			await setDoc(doc(db, 'statementsSubscribe', `${STATEMENT_ADMIN}--${STATEMENT}`), {
				statementId: STATEMENT,
				userId: STATEMENT_ADMIN,
				role: 'admin',
			});
			await setDoc(doc(db, 'statements', SIGN_DOC), { statementId: SIGN_DOC, creatorId: SIGN_OWNER });
			await setDoc(doc(db, 'documentCollaborators', SIGN_DOC, 'collaborators', SIGN_ADMIN), {
				permissionLevel: 'admin',
			});
			await setDoc(doc(db, 'documentCollaborators', SIGN_DOC, 'collaborators', SIGN_VIEWER), {
				permissionLevel: 'viewer',
			});
			await setDoc(doc(db, 'tableAssignments', TABLES_SESSION), {
				tableAssignmentId: TABLES_SESSION,
				hostUid: TABLES_HOST,
			});
			await setDoc(doc(db, 'agoraTopicPackages', PACKAGE), { topicPackageId: PACKAGE, creatorId: TEACHER });
			for (const [uid, role] of [
				[ORG_OWNER, 'owner'],
				[ORG_ADMIN, 'admin'],
				[ORG_VIEWER, 'viewer'],
			]) {
				await setDoc(doc(db, 'organizationMembers', `${ORG}--${uid}`), {
					memberId: `${ORG}--${uid}`,
					organizationId: ORG,
					userId: uid,
					role,
				});
			}
		});
		await env.withSecurityRulesDisabled(async (context) => {
			const storage = context.storage();
			await uploadBytes(ref(storage, `statements/${STATEMENT}/existing.png`), BYTES, PNG);
			await uploadBytes(ref(storage, `statements/${STATEMENT}/chat/existing.webp`), BYTES, WEBP);
			await uploadBytes(ref(storage, `logos/${SIGN_DOC}/existing.png`), BYTES, PNG);
			await uploadBytes(ref(storage, `studioProcesses/${ORG}/${PROCESS}/existing.pdf`), BYTES, PDF);
		});
	});

	after(async () => {
		await env?.cleanup();
	});

	const storageOf = (uid) =>
		env.authenticatedContext(uid, uid === ANON ? { firebase: { sign_in_provider: 'anonymous' } } : {}).storage();
	const upload = (uid, path, metadata = PNG) => uploadBytes(ref(storageOf(uid), path), BYTES, metadata);

	describe('statements', () => {
		it('lets an anonymous participant add a picture with a fresh name', async () => {
			await assertSucceeds(upload(ANON, `statements/${STATEMENT}/imgId-${RUN}`));
		});

		it('rejects replacing a picture that already exists', async () => {
			await assertFails(upload(ANON, `statements/${STATEMENT}/existing.png`));
		});

		it('rejects an SVG from a participant', async () => {
			await assertFails(upload(ANON, `statements/${STATEMENT}/x.svg`, SVG));
			await assertFails(upload(ANON, `statements/${STATEMENT}/anchor_icons/x.svg`, SVG));
		});

		it('rejects SVG smuggled through a content-type variant', async () => {
			await assertFails(
				upload(ANON, `statements/${STATEMENT}/y.svg`, { contentType: 'IMAGE/SVG+xml' }),
			);
		});

		it('lets a statement admin upload an SVG anchor icon, and only there', async () => {
			await assertSucceeds(upload(STATEMENT_ADMIN, `statements/${STATEMENT}/anchor_icons/${RUN}_icon_32x32.png`, SVG));
			await assertFails(upload(STATEMENT_ADMIN, `statements/${STATEMENT}/elsewhere.svg`, SVG));
		});

		it('keeps pictures public', async () => {
			const unauth = env.unauthenticatedContext().storage();
			await assertSucceeds(getBytes(ref(unauth, `statements/${STATEMENT}/existing.png`)));
		});

		it('lets nobody list the pictures of a statement', async () => {
			const unauth = env.unauthenticatedContext().storage();
			for (const storage of [unauth, storageOf(ANON), storageOf(ME), storageOf(STATEMENT_ADMIN)]) {
				await assertFails(listAll(ref(storage, `statements/${STATEMENT}`)));
				await assertFails(listAll(ref(storage, `statements/${STATEMENT}/chat`)));
			}
		});

		it('hides a chat picture from whoever is signed out and has only its path', async () => {
			const unauth = env.unauthenticatedContext().storage();
			await assertFails(getBytes(ref(unauth, `statements/${STATEMENT}/chat/existing.webp`)));
			await assertFails(getDownloadURL(ref(unauth, `statements/${STATEMENT}/chat/existing.webp`)));
		});

		it('lets a member paste a chat picture, and everybody open it by its download link', async () => {
			const picture = ref(storageOf(ME), `statements/${STATEMENT}/chat/${RUN}.webp`);
			await assertSucceeds(uploadBytes(picture, BYTES, WEBP));
			const link = await assertSucceeds(getDownloadURL(picture));
			const response = await fetch(link);
			assert.equal(response.status, 200);
			assert.equal((await response.arrayBuffer()).byteLength, BYTES.length);
		});
	});

	describe('public media', () => {
		it('opens by path, but no folder can be listed', async () => {
			const unauth = env.unauthenticatedContext().storage();
			await assertSucceeds(getBytes(ref(unauth, `logos/${SIGN_DOC}/existing.png`)));
			for (const folder of [
				`logos/${SIGN_DOC}`,
				`anchor_icons/${STATEMENT}`,
				'surveys/s1/logos',
				`agora/${PACKAGE}`,
				`agora/${PACKAGE}/materials`,
			]) {
				await assertFails(listAll(ref(unauth, folder)));
				await assertFails(listAll(ref(storageOf(ME), folder)));
			}
		});
	});

	describe('server-only folders', () => {
		it('rejects client uploads to anchor_icons and survey logos', async () => {
			await assertFails(upload(ANON, `anchor_icons/${STATEMENT}/x.png`));
			await assertFails(upload(ME, `surveys/s1/logos/x.png`));
		});
	});

	describe('Sign logos', () => {
		it('lets the document owner and an admin collaborator upload, SVG included', async () => {
			await assertSucceeds(upload(SIGN_OWNER, `logos/${SIGN_DOC}/1.png`));
			await assertSucceeds(upload(SIGN_ADMIN, `logos/${SIGN_DOC}/2.svg`, SVG));
		});

		it('rejects anyone else, including a viewer collaborator', async () => {
			await assertFails(upload(ANON, `logos/${SIGN_DOC}/3.png`));
			await assertFails(upload(ANON, `logos/${SIGN_DOC}/existing.png`));
			await assertFails(upload(SIGN_VIEWER, `logos/${SIGN_DOC}/4.png`));
			await assertFails(upload(SIGN_ADMIN, 'logos/no-such-doc/5.png'));
		});
	});

	describe('Tables explanation pictures', () => {
		const path = (name) => `tableAssignments/${TABLES_SESSION}/explanation/${name}`;

		it('lets the session host upload a picture and a guest read it', async () => {
			await assertSucceeds(upload(TABLES_HOST, path(`${RUN}-a.png`)));
			await assertSucceeds(upload(TABLES_HOST, path(`${RUN}-b.webp`), { contentType: 'image/webp' }));
			await assertSucceeds(getBytes(ref(storageOf(ANON), path(`${RUN}-a.png`))));
		});

		it('rejects a guest, another user and a signed-out visitor writing', async () => {
			await assertFails(upload(ANON, path(`${RUN}-c.png`)));
			await assertFails(upload(ME, path(`${RUN}-d.png`)));
			const unauth = env.unauthenticatedContext().storage();
			await assertFails(uploadBytes(ref(unauth, path(`${RUN}-e.png`)), BYTES, PNG));
		});

		it('rejects an SVG, a non-image and a picture over 5MB, even from the host', async () => {
			await assertFails(upload(TABLES_HOST, path(`${RUN}-f.svg`), SVG));
			await assertFails(upload(TABLES_HOST, path(`${RUN}-g.pdf`), PDF));
			const big = new Uint8Array(5 * 1024 * 1024 + 1);
			await assertFails(uploadBytes(ref(storageOf(TABLES_HOST), path(`${RUN}-h.png`)), big, PNG));
		});

		it('rejects replacing a picture and a write for a session that does not exist', async () => {
			await assertFails(upload(TABLES_HOST, path(`${RUN}-a.png`)));
			await assertFails(
				upload(TABLES_HOST, `tableAssignments/no-such-session/explanation/${RUN}-i.png`),
			);
		});

		it('keeps reading to signed-in users', async () => {
			const unauth = env.unauthenticatedContext().storage();
			await assertFails(getBytes(ref(unauth, path(`${RUN}-a.png`))));
		});
	});

	describe('Agora media', () => {
		it('lets the package’s teacher upload a video and an image', async () => {
			await assertSucceeds(upload(TEACHER, `agora/${PACKAGE}/scene-1-film.mp4`, VIDEO));
			await assertSucceeds(upload(TEACHER, `agora/${PACKAGE}/scene-1-img-a.png`));
		});

		it('lets the teacher re-upload a file of the same name', async () => {
			await assertSucceeds(upload(TEACHER, `agora/${PACKAGE}/scene-1-film.mp4`, VIDEO));
		});

		it('rejects an anonymous upload and another teacher', async () => {
			await assertFails(upload(ANON, `agora/${PACKAGE}/x.mp4`, VIDEO));
			await assertFails(upload(OTHER_TEACHER, `agora/${PACKAGE}/x.mp4`, VIDEO));
		});

		it('rejects a video in the materials folder', async () => {
			await assertFails(upload(TEACHER, `agora/${PACKAGE}/materials/x.mp4`, VIDEO));
		});

		it('rejects an SVG in the package folder', async () => {
			await assertFails(upload(TEACHER, `agora/${PACKAGE}/x.svg`, SVG));
		});

		it('lets the teacher add a material PDF and rejects anyone else', async () => {
			await assertSucceeds(upload(TEACHER, `agora/${PACKAGE}/materials/1-report.pdf`, PDF));
			await assertFails(upload(ANON, `agora/${PACKAGE}/materials/2-report.pdf`, PDF));
		});
	});
	describe('Studio process files', () => {
		const path = (name) => `studioProcesses/${ORG}/${PROCESS}/${name}`;

		it('lets an organization owner and admin add a file', async () => {
			await assertSucceeds(upload(ORG_OWNER, path(`${RUN}-owner.pdf`), PDF));
			await assertSucceeds(upload(ORG_ADMIN, path(`${RUN}-admin.png`)));
		});

		it('rejects a viewer, a stranger and a signed-out visitor adding one', async () => {
			await assertFails(upload(ORG_VIEWER, path(`${RUN}-viewer.pdf`), PDF));
			await assertFails(upload(ORG_STRANGER, path(`${RUN}-stranger.pdf`), PDF));
			const unauth = env.unauthenticatedContext().storage();
			await assertFails(uploadBytes(ref(unauth, path(`${RUN}-unauth.pdf`)), BYTES, PDF));
		});

		it('rejects an admin of another organization writing into this one', async () => {
			await assertFails(upload(ORG_ADMIN, `studioProcesses/org-2/${PROCESS}/${RUN}-x.pdf`, PDF));
		});

		it('lets every member read, a viewer included, and no one else', async () => {
			for (const uid of [ORG_OWNER, ORG_ADMIN, ORG_VIEWER]) {
				await assertSucceeds(getBytes(ref(storageOf(uid), path('existing.pdf'))));
			}
			await assertFails(getBytes(ref(storageOf(ORG_STRANGER), path('existing.pdf'))));
			const unauth = env.unauthenticatedContext().storage();
			await assertFails(getBytes(ref(unauth, path('existing.pdf'))));
		});

		it('rejects a file of 20MB or more, and accepts one just under', async () => {
			const limit = 20 * 1024 * 1024;
			await assertFails(
				uploadBytes(ref(storageOf(ORG_ADMIN), path(`${RUN}-big.pdf`)), new Uint8Array(limit), PDF),
			);
			await assertSucceeds(
				uploadBytes(ref(storageOf(ORG_ADMIN), path(`${RUN}-fits.pdf`)), new Uint8Array(limit - 1), PDF),
			);
		});

		it('rejects a page or an SVG that could run script', async () => {
			await assertFails(upload(ORG_ADMIN, path(`${RUN}-page.html`), { contentType: 'text/html' }));
			await assertFails(upload(ORG_ADMIN, path(`${RUN}-pic.svg`), SVG));
		});

		it('rejects replacing a file that exists', async () => {
			await assertFails(upload(ORG_ADMIN, path('existing.pdf'), PDF));
		});

		it('lets an admin delete a file and rejects a viewer', async () => {
			await assertSucceeds(upload(ORG_ADMIN, path(`${RUN}-gone.pdf`), PDF));

			await assertFails(deleteObject(ref(storageOf(ORG_VIEWER), path(`${RUN}-gone.pdf`))));
			await assertSucceeds(deleteObject(ref(storageOf(ORG_ADMIN), path(`${RUN}-gone.pdf`))));
		});
	});
});
