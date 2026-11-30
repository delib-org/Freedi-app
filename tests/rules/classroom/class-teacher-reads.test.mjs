import { after, before, describe, it } from 'node:test';
import { assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { collection, doc, getDocs, query, setDoc, where } from 'firebase/firestore';
import { CH, GQ, HOME, L, S1, S2, T, TABLE1, dbOf, makeClassWorld, statement, sub } from './classWorld.mjs';

/**
 * Class pen test M-7: a student who creates a question inside a lesson (their
 * table's own question) is not its teacher. Ratings and ballots under it are
 * read by an admin of the lesson or of the class home, not by its creator,
 * even when the server made the creator an admin of it.
 */
describe('who reads ratings and ballots under a lesson\'s question (class pen test M-7)', () => {
	let env;
	const OWNQ = 's1q';
	const MAINQ = 'mainq'; // another app's question: its creator still reads
	before(async () => {
		env = await makeClassWorld('class-teacher-reads', async (db) => {
			const { membership: _none, ...q } = statement(OWNQ, {
				parentId: L,
				topParentId: HOME,
				parents: [HOME, L],
				creatorId: S1,
				creator: { uid: S1, displayName: 'Dana' },
				statementSettings: { classRole: 'guiding' },
				classTable: { tableId: TABLE1, shared: false, coAuthors: [] },
			});
			await setDoc(doc(db, 'statements', OWNQ), q);
			await setDoc(doc(db, 'statements', MAINQ), statement(MAINQ, { creatorId: S1, creator: { uid: S1, displayName: 'Dana' } }));
			for (const s of [sub(S1, OWNQ, 'admin'), sub(S1, MAINQ, 'admin')]) {
				await setDoc(doc(db, 'statementsSubscribe', s.statementsSubscribeId), s);
			}
			for (const parentId of [OWNQ, CH, GQ, MAINQ]) {
				await setDoc(doc(db, 'evaluations', `${S2}--opt-${parentId}`), {
					evaluationId: `${S2}--opt-${parentId}`, parentId, statementId: `opt-${parentId}`, evaluatorId: S2, evaluation: -1, updatedAt: 1,
				});
				await setDoc(doc(db, 'votes', `${S2}--${parentId}`), {
					voteId: `${S2}--${parentId}`, userId: S2, parentId, statementId: `opt-${parentId}`, lastUpdate: 1, createdAt: 1,
				});
			}
		});
	});
	after(async () => {
		await env?.cleanup();
	});

	const ratings = (uid, parentId) => getDocs(query(collection(dbOf(env, uid), 'evaluations'), where('parentId', '==', parentId)));
	const ballots = (uid, parentId) => getDocs(query(collection(dbOf(env, uid), 'votes'), where('parentId', '==', parentId)));

	it('[A22b] the student who wrote the question cannot list classmates\' ratings under it', async () => {
		await assertFails(ratings(S1, OWNQ));
	});
	it('[A22c] ...nor their ballots', async () => {
		await assertFails(ballots(S1, OWNQ));
	});
	it('the teacher (lesson and home admin) reads both', async () => {
		await assertSucceeds(ratings(T, OWNQ));
		await assertSucceeds(ballots(T, OWNQ));
		await assertSucceeds(ratings(T, CH));
		await assertSucceeds(ratings(T, GQ));
		await assertSucceeds(ballots(T, GQ));
	});
	it('a challenge\'s ballots stay secret even from the teacher (unchanged)', async () => {
		await assertFails(ballots(T, CH));
	});
	it('outside Class the question\'s creator still reads ratings and ballots', async () => {
		await assertSucceeds(ratings(S1, MAINQ));
		await assertSucceeds(ballots(S1, MAINQ));
	});
});
