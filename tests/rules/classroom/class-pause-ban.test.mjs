import { after, before, describe, it } from 'node:test';
import { assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { doc, setDoc, updateDoc } from 'firebase/firestore';
import {
	BANNED, CH, CPN, GP, HOME, L, LP, P1, PP, S1, T, TABLE1, dbOf, makeClassWorld, newOption, option, statement,
} from './classWorld.mjs';

/**
 * Class pen test M-4: pause and ban hold on direct writes inside a lesson:
 * statement creates and updates, ratings, and votes on a challenge with no
 * ballot yet. A teacher is never held. Outside Class nothing changes.
 */
describe('pause and ban inside a lesson (class pen test M-4)', () => {
	let env;
	const OLD_ANSWER = 'paused-old-answer'; // S1's answer from before, in the paused lesson
	const MAINQ = 'mainq';
	before(async () => {
		env = await makeClassWorld('class-pause-ban', async (db) => {
			await setDoc(doc(db, 'statements', OLD_ANSWER), { ...option(OLD_ANSWER, GP, S1, 'Dana', `${LP}--1`), parents: [HOME, LP, GP] });
			await setDoc(doc(db, 'statements', MAINQ), statement(MAINQ));
			await setDoc(doc(db, 'statements', 'mainopt'), { ...statement('mainopt', { parentId: MAINQ, topParentId: MAINQ, parents: [MAINQ], statementType: 'option' }) });
		});
	});
	after(async () => {
		await env?.cleanup();
	});

	const rating = (uid, optionId, parentId) =>
		setDoc(doc(dbOf(env, uid), 'evaluations', `${uid}--${optionId}`), {
			evaluationId: `${uid}--${optionId}`, parentId, statementId: optionId, evaluatorId: uid, evaluation: 1, updatedAt: 2,
		});
	const vote = (uid, parentId, optionId) =>
		setDoc(doc(dbOf(env, uid), 'votes', `${uid}--${parentId}`), {
			voteId: `${uid}--${parentId}`, userId: uid, parentId, statementId: optionId, lastUpdate: 2, createdAt: 2,
		});
	const tableQuestion = (id, uid, lessonId, tableId) => ({
		...newOption(id, lessonId, uid),
		statementType: 'question',
		parents: [HOME, lessonId],
		statementSettings: { classRole: 'guiding' },
		classTable: { tableId, shared: false, coAuthors: [] },
	});

	describe('a paused lesson', () => {
		it('[P3] refuses a vote on a challenge with no ballot yet', async () => {
			await assertFails(vote(S1, CPN, PP));
		});
		it('[P4] refuses a rating', async () => {
			await assertFails(rating(S1, PP, CPN));
		});
		it('[P5] refuses a new table question', async () => {
			await assertFails(setDoc(doc(dbOf(env, S1), 'statements', 'pausedQ'), tableQuestion('pausedQ', S1, LP, `${LP}--1`)));
		});
		it('[P6] refuses an edit of one\'s own answer', async () => {
			await assertFails(updateDoc(doc(dbOf(env, S1), 'statements', OLD_ANSWER), { statement: 'edited while paused' }));
		});
		it('the teacher still edits', async () => {
			await assertSucceeds(updateDoc(doc(dbOf(env, T), 'statements', OLD_ANSWER), { hide: true, lastUpdate: 3 }));
		});
	});

	describe('a banned student in a live lesson', () => {
		it('[B3] cannot rate', async () => {
			await assertFails(rating(BANNED, P1, CH));
		});
		it('[B4] cannot vote on a challenge with no ballot yet', async () => {
			await assertFails(vote(BANNED, CH, P1));
		});
		it('[B5] cannot create a table question at their old table', async () => {
			await assertFails(setDoc(doc(dbOf(env, BANNED), 'statements', 'bannedQ'), tableQuestion('bannedQ', BANNED, L, TABLE1)));
		});
		it('[B7] cannot create a side doc', async () => {
			await assertFails(
				setDoc(doc(dbOf(env, BANNED), 'classSides', `${BANNED}--${L}`), { userId: BANNED, mainId: L, side: 1, camp: 'a', lastUpdate: 2 }),
			);
		});
	});

	describe('the same writes go through when they should', () => {
		it('a seated student rates, votes and writes a table question in a live lesson', async () => {
			await assertSucceeds(rating(S1, P1, CH));
			await assertSucceeds(vote(S1, CH, P1));
			await assertSucceeds(setDoc(doc(dbOf(env, S1), 'statements', 'liveQ'), tableQuestion('liveQ', S1, L, TABLE1)));
		});
		it('outside Class a rating needs no lesson', async () => {
			await assertSucceeds(rating(S1, 'mainopt', MAINQ));
		});
	});
});
