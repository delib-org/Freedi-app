import { after, before, beforeEach, describe, it } from 'node:test';
import { assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { deleteField, doc, setDoc, updateDoc } from 'firebase/firestore';
import { makeEnv, seed, statementDoc } from './helpers.mjs';

/**
 * R6 (audit 2026-11-23): nobody writes as a classmate.
 *  - A statement's `creator` object must name the writer on create
 *    (creatorId already had to). join-class table answers are client writes
 *    (c3Data.ts createClassOption) and show creator.displayName.
 *  - On a Class lesson subscription, renameRequested is raised only by the
 *    server or the lesson's admins, and a student changes user.displayName
 *    only for a first name or while a new one was asked for
 *    (views/student/c2/saveName.ts, studentWrites.ts ensureMemberSubscription).
 */
describe('join-class: creator identity and renaming (R6)', () => {
	let env;
	const TEACHER = 'u-teacher';
	const S1 = 'u-s1';
	const S2 = 'u-s2';
	const NEWBIE = 'u-newbie';
	const LESSON = 'lesson-r6';
	const GUIDING = 'lesson-r6-guiding';
	const MAIN_Q = 'main-q-r6';

	const plan = { lessonPlan: { steps: ['waiting', 'tables', 'vote'], stepIndex: 1 } };
	const statement = (id, extra = {}) => ({
		statementId: id,
		statement: `statement ${id}`,
		parentId: 'top',
		topParentId: id,
		parents: [],
		statementType: 'question',
		creatorId: TEACHER,
		creator: { uid: TEACHER, displayName: 'Teacher' },
		membership: { access: 'openToAll' },
		...extra,
	});
	const sub = (uid, sid, role, extra = {}) => ({
		statementsSubscribeId: `${uid}--${sid}`,
		userId: uid,
		statementId: sid,
		role,
		user: { uid, displayName: `name of ${uid}`, isAnonymous: true },
		...extra,
	});
	const subRef = (db, uid, sid) => doc(db, 'statementsSubscribe', `${uid}--${sid}`);
	const as = (uid) => env.authenticatedContext(uid).firestore();

	before(async () => {
		env = await makeEnv('join-class-creator-identity');
	});

	beforeEach(async () => {
		await env.clearFirestore();
		await seed(env, async (db) => {
			await setDoc(doc(db, 'statements', LESSON), statement(LESSON, { statementSettings: plan }));
			await setDoc(
				doc(db, 'statements', GUIDING),
				statement(GUIDING, {
					parentId: LESSON,
					topParentId: LESSON,
					parents: [LESSON],
					statementSettings: { classRole: 'guiding' },
				}),
			);
			await setDoc(doc(db, 'statements', MAIN_Q), statement(MAIN_Q));
			await setDoc(subRef(db, TEACHER, LESSON), sub(TEACHER, LESSON, 'admin'));
			await setDoc(subRef(db, S1, LESSON), sub(S1, LESSON, 'member'));
			await setDoc(subRef(db, S2, LESSON), sub(S2, LESSON, 'member', { renameRequested: true }));
			await setDoc(
				subRef(db, NEWBIE, LESSON),
				sub(NEWBIE, LESSON, 'member', { user: { uid: NEWBIE, displayName: '', isAnonymous: true } }),
			);
			await setDoc(subRef(db, S1, MAIN_Q), sub(S1, MAIN_Q, 'member'));
		});
	});

	after(async () => {
		await env?.cleanup();
	});

	describe('creating a statement', () => {
		// No table marker: since class pen test M-6 only the server writes a
		// marked answer (tests/rules/classroom/class-table-answers.test.mjs).
		const answer = (id, uid, creator) =>
			statementDoc({
				statementId: id,
				uid,
				overrides: {
					parentId: GUIDING,
					topParentId: LESSON,
					parents: [LESSON, GUIDING],
					creator,
				},
			});

		// Class pen test M-5: under a lesson's question only the server or a
		// teacher writes, so even an honest client answer is refused now.
		it('a table answer from a client is refused, even written as yourself (class pen test M-5)', async () => {
			await assertFails(
				setDoc(
					doc(as(S1), 'statements', 'a-own'),
					answer('a-own', S1, { uid: S1, displayName: 'name of u-s1', isAnonymous: true }),
				),
			);
		});

		it('a table answer carrying a classmate\'s creator is refused', async () => {
			await assertFails(
				setDoc(
					doc(as(S1), 'statements', 'a-spoof'),
					answer('a-spoof', S1, { uid: S2, displayName: 'name of u-s2', isAnonymous: true }),
				),
			);
		});

		it('a creator without a uid is refused', async () => {
			await assertFails(
				setDoc(
					doc(as(S1), 'statements', 'a-nouid'),
					answer('a-nouid', S1, { displayName: 'name of u-s2' }),
				),
			);
		});

		it('main app: an option created as yourself is accepted', async () => {
			await assertSucceeds(
				setDoc(
					doc(as(S1), 'statements', 'm-own'),
					statementDoc({
						statementId: 'm-own',
						uid: S1,
						overrides: { parentId: MAIN_Q, topParentId: MAIN_Q, parents: [MAIN_Q] },
					}),
				),
			);
		});

		it('main app: an option created under another user\'s creator is refused', async () => {
			await assertFails(
				setDoc(
					doc(as(S1), 'statements', 'm-spoof'),
					statementDoc({
						statementId: 'm-spoof',
						uid: S1,
						overrides: {
							parentId: MAIN_Q,
							topParentId: MAIN_Q,
							parents: [MAIN_Q],
							creator: { uid: S2, displayName: 'Someone else' },
						},
					}),
				),
			);
		});

		it('a statement with no creator object (Flow) is unaffected', async () => {
			const { creator: _none, ...noCreator } = statementDoc({
				statementId: 'f-own',
				uid: S1,
				overrides: { parentId: MAIN_Q, topParentId: MAIN_Q, parents: [MAIN_Q] },
			});
			await assertSucceeds(setDoc(doc(as(S1), 'statements', 'f-own'), noCreator));
		});
	});

	describe('renaming on a Class lesson subscription', () => {
		it('a named student cannot rename themselves unasked', async () => {
			await assertFails(
				updateDoc(subRef(as(S1), S1, LESSON), { 'user.displayName': 'name of u-s2', lastUpdate: 1 }),
			);
		});

		it('saveMyName unasked (name + renameRequested: false) is refused for a named student', async () => {
			await assertFails(
				updateDoc(subRef(as(S1), S1, LESSON), {
					'user.displayName': 'name of u-s2',
					renameRequested: false,
					lastUpdate: 1,
				}),
			);
		});

		it('a student cannot raise renameRequested to open their own window', async () => {
			await assertFails(updateDoc(subRef(as(S1), S1, LESSON), { renameRequested: true, lastUpdate: 1 }));
		});

		it('a student asked for a new name saves it (saveMyName)', async () => {
			await assertSucceeds(
				updateDoc(subRef(as(S2), S2, LESSON), {
					'user.displayName': 'new name',
					renameRequested: false,
					lastUpdate: 1,
				}),
			);
		});

		it('a student with no name yet saves a first name (saveMyName)', async () => {
			await assertSucceeds(
				updateDoc(subRef(as(NEWBIE), NEWBIE, LESSON), {
					'user.displayName': 'first name',
					renameRequested: false,
					lastUpdate: 1,
				}),
			);
		});

		it('a student with no name yet is patched from the device (ensureMemberSubscription)', async () => {
			await assertSucceeds(
				updateDoc(subRef(as(NEWBIE), NEWBIE, LESSON), { 'user.displayName': 'device name', lastUpdate: 1 }),
			);
		});

		it('a student may clear renameRequested', async () => {
			await assertSucceeds(updateDoc(subRef(as(S2), S2, LESSON), { renameRequested: deleteField() }));
		});

		it('other own writes on a sub that has renameRequested still pass', async () => {
			await assertSucceeds(
				updateDoc(subRef(as(S2), S2, LESSON), { proposalRepliesReadAt: 5, lastUpdate: 2 }),
			);
		});

		it('a student cannot join a lesson with renameRequested already raised', async () => {
			const fresh = 'u-fresh';
			await assertFails(
				setDoc(subRef(as(fresh), fresh, LESSON), sub(fresh, LESSON, 'member', { renameRequested: true })),
			);
			await assertSucceeds(setDoc(subRef(as(fresh), fresh, LESSON), sub(fresh, LESSON, 'member')));
		});

		it('the lesson\'s teacher raises renameRequested on a student', async () => {
			await assertSucceeds(updateDoc(subRef(as(TEACHER), S1, LESSON), { renameRequested: true, lastUpdate: 1 }));
		});

		it('a classmate cannot raise it on someone else', async () => {
			await assertFails(updateDoc(subRef(as(S2), S1, LESSON), { renameRequested: true, lastUpdate: 1 }));
		});

		it('main app: renaming one\'s own subscription elsewhere is unchanged', async () => {
			await assertSucceeds(
				updateDoc(subRef(as(S1), S1, MAIN_Q), { 'user.displayName': 'renamed', lastUpdate: 1 }),
			);
		});
	});
});
