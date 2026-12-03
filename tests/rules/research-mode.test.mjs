import { after, before, describe, it } from 'node:test';
import { assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { deleteDoc, doc, getDoc, setDoc, updateDoc } from 'firebase/firestore';
import { evaluationDoc, makeEnv, seed, seedDefaultParents, statementDoc } from './helpers.mjs';

/** Sign Research Mode: scores, arguments and examinations come from the server only. */
describe('Research Mode', () => {
	let env;
	const ME = 'researcher';
	const validity = { alpha: 2, beta: 2, stands: 0.5, modelVersion: 'v' };
	const db = () => env.authenticatedContext(ME).firestore();

	before(async () => {
		env = await makeEnv('research-mode');
		await seedDefaultParents(env);
		await seed(env, async (admin) => {
			const mine = statementDoc({ statementId: 'x', uid: ME });
			await setDoc(doc(admin, 'statements', 'plain'), { ...mine, statementId: 'plain' });
			await setDoc(doc(admin, 'statements', 'argument'), { ...mine, statementId: 'argument', researchValidity: validity });
		});
	});
	after(async () => env?.cleanup());

	const fresh = (id, extra = {}) => ({
		...statementDoc({ statementId: 'x', uid: ME }), statementId: id, ...extra,
	});

	it('still lets a person create and edit an ordinary statement', async () => {
		await assertSucceeds(setDoc(doc(db(), 'statements', 'new'), fresh('new')));
		await assertSucceeds(updateDoc(doc(db(), 'statements', 'plain'), { statement: 'Edited' }));
	});
	it('refuses to create an argument or a score', async () => {
		await assertFails(setDoc(doc(db(), 'statements', 'f1'), fresh('f1', { researchValidity: validity })));
		await assertFails(setDoc(doc(db(), 'statements', 'f2'), fresh('f2', { researchScore: { mean: 1 } })));
	});
	it('refuses to add them to your own statement', async () => {
		await assertFails(updateDoc(doc(db(), 'statements', 'plain'), { researchValidity: validity }));
		await assertFails(updateDoc(doc(db(), 'statements', 'plain'), { researchScore: { mean: 1 } }));
	});
	it('refuses to edit or delete your own argument directly', async () => {
		await assertFails(updateDoc(doc(db(), 'statements', 'argument'), { statement: 'Other' }));
		await assertFails(updateDoc(doc(db(), 'statements', 'argument'), { evidence: {} }));
		await assertFails(deleteDoc(doc(db(), 'statements', 'argument')));
	});
	it('refuses a vote that claims to come from the server', async () => {
		const vote = evaluationDoc({ evaluatorId: ME, statementId: 'plain' });
		const at = doc(db(), 'evaluations', `${ME}--plain`);
		await assertFails(setDoc(at, { ...vote, researchVote: true }));
		await assertFails(setDoc(at, { ...vote, source: 'sign' }));
		await assertSucceeds(setDoc(at, vote));
	});
	it('refuses to change the value of a server-written vote, but lets it be replaced by an ordinary one', async () => {
		const vote = evaluationDoc({ evaluatorId: ME, statementId: 'argument' });
		await seed(env, (admin) => setDoc(doc(admin, 'evaluations', `${ME}--argument`), { ...vote, source: 'sign', researchVote: true }));
		await assertFails(updateDoc(doc(db(), 'evaluations', `${ME}--argument`), { evaluation: -1 }));
		await assertSucceeds(setDoc(doc(db(), 'evaluations', `${ME}--argument`), vote));
	});
	it('keeps the job queue and the verdicts closed', async () => {
		await assertFails(setDoc(doc(db(), 'researchModeJobs', 'j'), { kind: 'document' }));
		await assertFails(getDoc(doc(db(), 'researchModeJobs', 'j')));
		await assertFails(setDoc(doc(db(), 'evidenceVerdicts', 'x', 'versions', 'v'), { force: 1 }));
	});
});
