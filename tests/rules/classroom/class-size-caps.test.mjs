import { after, before, describe, it } from 'node:test';
import { assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { doc, setDoc, updateDoc } from 'firebase/firestore';
import { A2, CH, GQ, HOME, L, P1, S1, T, TABLE1, dbOf, makeClassWorld, newOption, statement } from './classWorld.mjs';

/**
 * Class pen test L-1: sizes and clocks inside a lesson. A document near 1 MB
 * breaks later server writes and every listener; a far-future lastUpdate pins
 * a statement on top of every "recent" sort.
 */
describe('size and clock caps inside a lesson (class pen test L-1)', () => {
	let env;
	const BIG = 'x'.repeat(900_000);
	before(async () => {
		env = await makeClassWorld('class-size-caps', async (db) => {
			await setDoc(doc(db, 'statements', 'mainq'), statement('mainq'));
		});
	});
	after(async () => {
		await env?.cleanup();
	});

	const upd = (uid, id, patch) => updateDoc(doc(dbOf(env, uid), 'statements', id), patch);
	const rating = (uid, optionId, parentId, extra = {}) =>
		setDoc(doc(dbOf(env, uid), 'evaluations', `${uid}--${optionId}`), {
			evaluationId: `${uid}--${optionId}`, parentId, statementId: optionId, evaluatorId: uid, evaluation: 1, updatedAt: Date.now(),
			evaluator: { uid, displayName: 'Dana', photoURL: null, isAnonymous: true },
			...extra,
		});

	it('[A8] no 900 KB `joined` on a classmate\'s proposal', async () => {
		await assertFails(upd(S1, P1, { joined: [{ uid: S1, displayName: BIG }] }));
		await assertFails(upd(S1, P1, { joined: [S1] }));
	});
	it('[A8b] no fake `evidence` or `organizers` on the challenge', async () => {
		await assertFails(upd(S1, CH, { evidence: { fake: true } }));
		await assertFails(upd(S1, CH, { organizers: [{ uid: 'u-s2', displayName: 'Noa' }] }));
	});
	it('[A8c] no `joined` on the lesson itself', async () => {
		await assertFails(upd(S1, L, { joined: [BIG] }));
	});
	it('[A19g] no far-future lastUpdate on the lesson, a question or an answer', async () => {
		await assertFails(upd(S1, L, { lastUpdate: 9e15 }));
		await assertFails(upd(S1, A2, { lastChildUpdate: 9e15 }));
		await assertSucceeds(upd(S1, L, { lastUpdate: Date.now() }));
	});
	it('[A13] no 900 KB text in a statement written into a lesson', async () => {
		const q = (id, text) => ({
			...newOption(id, L, S1),
			statement: text,
			statementType: 'question',
			parents: [HOME, L],
			statementSettings: { classRole: 'guiding' },
			classTable: { tableId: TABLE1, shared: false, coAuthors: [] },
		});
		await assertFails(setDoc(doc(dbOf(env, S1), 'statements', 'bigQ'), q('bigQ', BIG)));
		await assertFails(setDoc(doc(dbOf(env, S1), 'statements', 'bigQ2'), q('bigQ2', 'x'.repeat(1001))));
		await assertSucceeds(setDoc(doc(dbOf(env, S1), 'statements', 'okQ'), q('okQ', 'What do we ask?')));
	});
	it('[A13b] no extra 900 KB field, or a 900 KB name, in a rating inside a lesson', async () => {
		await assertFails(rating(S1, A2, GQ, { junk: BIG }));
		await assertFails(rating(S1, A2, GQ, { evaluator: { uid: S1, displayName: BIG } }));
		await assertFails(rating(S1, A2, GQ, { updatedAt: 9e15 }));
		await assertSucceeds(rating(S1, A2, GQ));
	});
	it('[A13c] a rating out of range is refused (unchanged)', async () => {
		await assertFails(rating(S1, P1, CH, { evaluation: 5 }));
	});
	it('the teacher still writes their lesson; outside Class nothing changes', async () => {
		await assertSucceeds(upd(T, L, { statement: 'Lesson title', lastUpdate: Date.now() }));
		await assertSucceeds(upd(S1, 'mainq', { joined: [S1] }));
	});
});
