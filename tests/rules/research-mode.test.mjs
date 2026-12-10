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
		for (const field of ['researchSourceUrl', 'researchImprovesOn', 'researchLink', 'researchPartOf', 'researchCarriedFrom', 'researchIsAnswered', 'researchSupersededBy', 'researchAnswers', 'researchAnswerText', 'researchCurrentWordingId', 'researchEarlierWordings', 'researchFirstDocumentId', 'researchIsDraft']) {
			await assertFails(setDoc(doc(db(), 'statements', 'f3'), fresh('f3', { [field]: 'x' })));
			await assertFails(updateDoc(doc(db(), 'statements', 'plain'), { [field]: 'x' }));
		}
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
		await assertFails(setDoc(at, { ...vote, source: 'sign' }));
		await assertSucceeds(setDoc(at, vote));
	});
	it('lets an evaluation the server wrote be replaced by an ordinary one, which does not count', async () => {
		const vote = evaluationDoc({ evaluatorId: ME, statementId: 'plain2' });
		const at = doc(db(), 'evaluations', `${ME}--plain2`);
		await seed(env, (admin) => setDoc(doc(admin, 'evaluations', `${ME}--plain2`), { ...vote, source: 'sign' }));
		await assertFails(updateDoc(at, { evaluation: -1 }));
		await assertSucceeds(setDoc(at, vote));
	});
	it('keeps the text and place of a scored wording, and lets the rest change', async () => {
		const at = doc(db(), 'statements', 'wording');
		await seed(env, (admin) => setDoc(doc(admin, 'statements', 'wording'), fresh('wording', { researchScore: { mean: 0.5 } })));
		await assertFails(updateDoc(at, { statement: 'Other' }));
		await assertFails(updateDoc(at, { parentId: 'top-1' }));
		await assertFails(deleteDoc(at));
		await assertSucceeds(updateDoc(at, { description: 'fine' }));
	});
	it('lets an editor change a scored paragraph, as today', async () => {
		const score = { researchScore: { mean: 0.5 } };
		const kinds = { par: { statementType: 'paragraph' }, official: { doc: { isOfficialParagraph: true, order: 0 } } };
		for (const [id, kind] of Object.entries(kinds)) {
			await seed(env, (admin) => setDoc(doc(admin, 'statements', id), fresh(id, { ...score, ...kind })));
			await assertSucceeds(updateDoc(doc(db(), 'statements', id), { statement: 'Edited' }));
			await assertFails(updateDoc(doc(db(), 'statements', id), { researchScore: { mean: 1 } }));
			await assertSucceeds(deleteDoc(doc(db(), 'statements', id)));
		}
	});
	it('keeps the text of a tested paragraph while the mode is on', async () => {
		const tested = { researchScore: { mean: 0.5, evidenceMass: 1 }, statementType: 'paragraph' };
		const set = (researchMode) => seed(env, async (admin) => {
			await setDoc(doc(admin, 'statements', 'rdoc'), fresh('rdoc', { statementType: 'document', signSettings: { researchMode } }));
			await setDoc(doc(admin, 'statements', 'tested'), fresh('tested', { ...tested, parentId: 'rdoc' }));
			await setDoc(doc(admin, 'statements', 'untested'), fresh('untested', { ...tested, researchScore: { mean: 0.5, evidenceMass: 0 }, parentId: 'rdoc' }));
		});
		const edit = (id, change = { statement: 'Edited' }) => updateDoc(doc(db(), 'statements', id), change);
		await set(true);
		await assertFails(edit('tested'));
		await assertSucceeds(edit('tested', { lastUpdate: 5 }));
		await assertSucceeds(edit('untested'));
		await set(false);
		await assertSucceeds(edit('tested'));
	});
	it('keeps the job queue and the verdicts closed', async () => {
		await assertFails(setDoc(doc(db(), 'researchModeJobs', 'j'), { kind: 'document' }));
		await assertFails(getDoc(doc(db(), 'researchModeJobs', 'j')));
		const vote = doc(db(), 'researchExaminations', `${ME}--argument`);
		await assertFails(setDoc(vote, { evaluatorId: ME, evaluation: 1 }));
		await assertFails(getDoc(vote));
		await assertFails(getDoc(doc(db(), 'researchReplacements', 'p')));
		await assertFails(setDoc(doc(db(), 'researchReplacements', 'p'), { accruedMs: 1e12 }));
		await assertFails(getDoc(doc(db(), 'researchFollowers', `d--${ME}`)));
		await assertFails(setDoc(doc(db(), 'researchFollowers', `d--${ME}`), { frequency: 'instant' }));
		await assertFails(setDoc(doc(db(), 'evidenceVerdicts', 'x', 'versions', 'v'), { force: 1 }));
	});
});
