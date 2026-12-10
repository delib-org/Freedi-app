import { describe, it, before, after } from 'node:test';
import { assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { doc, setDoc } from 'firebase/firestore';
import { makeEnv, seed } from '../helpers.mjs';

/**
 * A teacher writing in the main app inside their own class home. The main app
 * puts a zeroed `evaluation` on every new statement (createStatementObject);
 * the class tallies rule (pen test M-5) refused it, so messages failed with
 * "Missing or insufficient permissions". Zeros pass; real tallies do not.
 */
describe('class home: main-app messages by its teacher', () => {
	let env;
	const T = 'u-teacher';
	const HOME = `jcTeacher_${T}`;
	const as = (uid) => env.authenticatedContext(uid).firestore();
	const msg = (id, extra = {}) => ({
		statementId: id,
		statement: 'hello',
		statementType: 'statement',
		parentId: HOME,
		topParentId: HOME,
		parents: [HOME],
		creatorId: T,
		creator: { uid: T, displayName: 'T' },
		accessScope: HOME,
		consensus: 0,
		lastUpdate: 1,
		createdAt: 1,
		...extra,
	});

	before(async () => {
		env = await makeEnv('class-home-main-app-messages');
		await seed(env, async (db) => {
			await setDoc(doc(db, 'statements', HOME), {
				statementId: HOME, statement: 'home', statementType: 'group',
				parentId: 'top', topParentId: HOME, parents: ['top'], accessScope: HOME,
				creatorId: T, creator: { uid: T, displayName: 'T' },
				membership: { access: 'secret' },
				statementSettings: { classHome: { kind: 'teacher', uid: T } },
			});
			await setDoc(doc(db, 'statementsSubscribe', `${T}--${HOME}`), {
				statementsSubscribeId: `${T}--${HOME}`, userId: T, statementId: HOME, role: 'admin',
			});
		});
	});
	after(async () => { await env?.cleanup(); });

	it('a message with no evaluation block', async () => {
		await assertSucceeds(setDoc(doc(as(T), 'statements', 'm1'), msg('m1')));
	});
	it('a message as the main app sends it (zeroed evaluation)', async () => {
		await assertSucceeds(setDoc(doc(as(T), 'statements', 'm2'), msg('m2', {
			evaluation: { numberOfEvaluators: 0, sumEvaluations: 0, agreement: 0, averageEvaluation: 0, evaluationRandomNumber: 0.5, viewed: 0 },
			statementSettings: { enableAddEvaluationOption: true, enableAddVotingOption: true },
			results: [], hasChildren: true, randomSeed: 0.3,
		})));
	});
	it('still refuses preset tallies', async () => {
		await assertFails(setDoc(doc(as(T), 'statements', 'm3'), msg('m3', {
			evaluation: { numberOfEvaluators: 9, sumEvaluations: 9, agreement: 1, averageEvaluation: 1, evaluationRandomNumber: 0.5, viewed: 0 },
		})));
		await assertFails(setDoc(doc(as(T), 'statements', 'm4'), msg('m4', {
			evaluation: { sumPro: 5 },
		})));
	});
});
