import { after, before, describe, it } from 'node:test';
import { assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { deleteDoc, doc, setDoc } from 'firebase/firestore';
import { L, S1, S2, dbOf, makeClassWorld, statement, sub } from './classWorld.mjs';

/**
 * Class pen test M-8: a student's subscription to a Class lesson is not
 * deleted by the student, so the rename lock and the "chose a side" mark
 * cannot be shed by deleting it and making it again [A21, F4].
 */
describe('deleting a Class lesson subscription (class pen test M-8)', () => {
	let env;
	const MAINQ = 'mainq';
	before(async () => {
		env = await makeClassWorld('class-subscription-delete', async (db) => {
			await setDoc(doc(db, 'statements', MAINQ), statement(MAINQ));
			const s = sub(S1, MAINQ, 'member');
			await setDoc(doc(db, 'statementsSubscribe', s.statementsSubscribeId), s);
		});
	});
	after(async () => {
		await env?.cleanup();
	});

	it('[A21, F4] a student cannot delete their own lesson subscription', async () => {
		await assertFails(deleteDoc(doc(dbOf(env, S1), 'statementsSubscribe', `${S1}--${L}`)));
	});

	it('[A21] so a recreate under a classmate\'s name never gets that far', async () => {
		await assertFails(
			setDoc(doc(dbOf(env, S1), 'statementsSubscribe', `${S1}--${L}`), sub(S1, L, 'member', { user: { uid: S1, displayName: 'Noa' } })),
		);
	});

	it('nor a classmate\'s', async () => {
		await assertFails(deleteDoc(doc(dbOf(env, S1), 'statementsSubscribe', `${S2}--${L}`)));
	});

	it('outside Class a member still leaves (deletes their subscription)', async () => {
		await assertSucceeds(deleteDoc(doc(dbOf(env, S1), 'statementsSubscribe', `${S1}--${MAINQ}`)));
	});
});
