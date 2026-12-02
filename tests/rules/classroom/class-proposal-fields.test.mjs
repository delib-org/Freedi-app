import { after, before, beforeEach, describe, it } from 'node:test';
import { assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { doc, setDoc, updateDoc } from 'firebase/firestore';
import { seed } from '../helpers.mjs';
import { P1, PM, S1, S2, STATEMENTS, T, TABLE2, dbOf, makeClassWorld, sub } from './classWorld.mjs';

/**
 * Class pen test H-2: the author of a class proposal (an option under the
 * lesson's challenge) may not touch what the ballot is built from. Only a
 * host (an admin of the challenge or of the class home, or a system admin)
 * changes anything beyond the participation fields.
 */
describe('a class proposal: the author changes nothing the ballot reads (class pen test H-2)', () => {
	let env;
	before(async () => {
		env = await makeClassWorld('class-proposal-fields', async (db) => {
			// the main app makes an author an admin of their own answer
			const own = sub(S1, PM, 'admin');
			await setDoc(doc(db, 'statementsSubscribe', own.statementsSubscribeId), own);
		});
	});
	beforeEach(async () => {
		await seed(env, (db) => setDoc(doc(db, 'statements', PM), STATEMENTS[PM]));
	});
	after(async () => {
		await env?.cleanup();
	});

	const own = (patch) => updateDoc(doc(dbOf(env, S1), 'statements', PM), patch);

	it('[A9b] cannot un-hide the proposal the teacher hid', async () => {
		await assertFails(own({ hide: false }));
	});
	it('[A9c] cannot set consensus or the evaluation aggregates', async () => {
		await assertFails(own({ consensus: 999 }));
		await assertFails(own({ evaluation: { sumEvaluations: 999, numberOfEvaluators: 999, agreement: 1 }, totalEvaluators: 999 }));
	});
	it('[A9d] cannot change accessScope', async () => {
		await assertFails(own({ accessScope: 'elsewhere' }));
	});
	it('[A9e] cannot move it to another table', async () => {
		await assertFails(own({ classTable: { tableId: TABLE2, coAuthors: [S2] } }));
	});
	it('[A9f] cannot add a description (no language check)', async () => {
		await assertFails(own({ description: 'insult about a classmate' }));
	});
	it('[A9g] cannot set classEditedAt', async () => {
		await assertFails(own({ classEditedAt: 1 }));
	});
	it('may still bump the participation clock', async () => {
		await assertSucceeds(own({ lastUpdate: 5, lastChildUpdate: 5 }));
	});

	it('a classmate cannot either [A19d], nor the author of another proposal', async () => {
		await assertFails(updateDoc(doc(dbOf(env, S2), 'statements', PM), { consensus: -99 }));
		await assertFails(updateDoc(doc(dbOf(env, S2), 'statements', P1), { consensus: 99 }));
	});

	it('the teacher (home admin) hides, shows and force-shows (setOptionFlag)', async () => {
		await assertSucceeds(updateDoc(doc(dbOf(env, T), 'statements', PM), { hide: false, lastUpdate: 6 }));
		await assertSucceeds(updateDoc(doc(dbOf(env, T), 'statements', PM), { forceShow: true, lastUpdate: 7 }));
		await assertSucceeds(updateDoc(doc(dbOf(env, T), 'statements', PM), { hide: true, lastUpdate: 8 }));
	});
});
