import { after, before, describe, it } from 'node:test';
import { assertFails } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, writeBatch } from 'firebase/firestore';
import { L, T, X, dbOf, makeClassWorld, statement, sub } from './classWorld.mjs';

/**
 * Class pen test M-2 (rules part) and X4b: a statement admin cannot claim
 * free class codes for statements they make themselves, a lesson keeps at
 * most the one code it gets, and a get does not tell a free code from a used
 * one.
 */
describe('claiming class codes (class pen test M-2, X8, X4b)', () => {
	let env;
	const OWN = 'xOwn'; // a stranger's own statement, which they administer
	const CODED = 'lessonCoded'; // a lesson that already has its code
	before(async () => {
		env = await makeClassWorld('class-codes-claim', async (db) => {
			await setDoc(doc(db, 'statements', OWN), statement(OWN, { creatorId: X, creator: { uid: X } }));
			await setDoc(doc(db, 'statements', CODED), statement(CODED, {
				statementSettings: { lessonPlan: { steps: ['waiting'], stepIndex: 0 }, classCode: '111111' },
			}));
			for (const s of [sub(X, OWN, 'admin'), sub(T, CODED, 'admin')]) {
				await setDoc(doc(db, 'statementsSubscribe', s.statementsSubscribeId), s);
			}
			await setDoc(doc(db, 'classCodes', '111111'), { mainId: CODED, createdAt: 1 });
		});
	});
	after(async () => {
		await env?.cleanup();
	});

	const claim = (uid, code, mainId) => {
		const db = dbOf(env, uid);
		const batch = writeBatch(db);
		batch.set(doc(db, 'classCodes', code), { mainId, createdAt: 2 });
		batch.set(doc(db, 'statements', mainId), { statementSettings: { classCode: code }, lastUpdate: 2 }, { merge: true });

		return batch.commit();
	};

	it('[X8] a stranger cannot squat a code for a statement they administer that is not a lesson', async () => {
		await assertFails(claim(X, '999999', OWN));
		await assertFails(setDoc(doc(dbOf(env, X), 'classCodes', '999998'), { mainId: OWN, createdAt: 2 }));
	});

	it('a teacher cannot take a second code for a lesson that has one', async () => {
		await assertFails(claim(T, '222222', CODED));
	});

	it('a teacher cannot claim a code for a lesson that is not theirs', async () => {
		await assertFails(claim(X, '333333', L));
	});

	it('[X4b] a get of a free code is refused like a get of a used one', async () => {
		await assertFails(getDoc(doc(dbOf(env, X), 'classCodes', '000001')));
		await assertFails(getDoc(doc(dbOf(env, X), 'classCodes', '111111')));
	});
});
