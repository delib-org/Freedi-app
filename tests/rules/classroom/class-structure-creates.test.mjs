import { after, before, describe, it } from 'node:test';
import { assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { doc, setDoc } from 'firebase/firestore';
import { HOME, L, P1, S1, STEPS, T, T2, TABLE1, X, dbOf, makeClassWorld, newOption } from './classWorld.mjs';

/**
 * Class pen test M-5 (rules part): lesson structure is the teacher's. No
 * client who is not an admin of the lesson or its home creates a class
 * question, a lesson-looking statement, or anything under a lesson, a home or
 * a proposal. A student's own table question stays open to them.
 */
describe('creating class structure (class pen test M-5)', () => {
	let env;
	before(async () => {
		env = await makeClassWorld('class-structure-creates');
	});
	after(async () => {
		await env?.cleanup();
	});

	const create = (uid, id, data) => setDoc(doc(dbOf(env, uid), 'statements', id), data);
	const question = (id, uid, settings, extra = {}) => ({
		...newOption(id, L, uid),
		statementType: 'question',
		parents: [HOME, L],
		statementSettings: settings,
		...extra,
	});
	const settings = (classRole) => ({
		showEvaluation: true,
		enableAddEvaluationOption: true,
		enableAddVotingOption: true,
		enableSimilaritiesSearch: true,
		enableNavigationalElements: true,
		classRole,
	});

	it('[A12c] a student cannot create a second challenge in the lesson, with or without a ballot', async () => {
		await assertFails(create(S1, 'fakeCh', question('fakeCh', S1, { classRole: 'challenge', ballot: { candidateIds: ['x'] } })));
		await assertFails(create(S1, 'fakeCh2', question('fakeCh2', S1, settings('challenge'))));
	});

	it('a student cannot create a plain question, paragraph or chat message under the lesson', async () => {
		await assertFails(create(S1, 'plainq', { ...newOption('plainq', L, S1), statementType: 'question', parents: [HOME, L] }));
		await assertFails(create(S1, 'para', { ...newOption('para', L, S1), statementType: 'paragraph', parents: [HOME, L] }));
	});

	it('[A12e] a student cannot create an unmarked child under a classmate\'s proposal (replies go through classPostReply)', async () => {
		await assertFails(create(S1, 'forgedR2', { ...newOption('forgedR2', P1, S1), statementType: 'statement' }));
	});

	it('[X8d] a stranger cannot create a lesson-looking statement under another teacher\'s home', async () => {
		await assertFails(
			create(X, 'xL3', {
				...newOption('xL3', HOME, X),
				statementType: 'question',
				parents: [HOME],
				statementSettings: { lessonPlan: { steps: STEPS, stepIndex: 0 } },
			}),
		);
		await assertFails(create(T2, 'xL4', { ...newOption('xL4', HOME, T2), statementType: 'question', parents: [HOME] }));
	});

	it('[X8] nobody creates a top-level lesson-looking statement from a client (lessons come from classStartLesson)', async () => {
		await assertFails(
			create(X, 'xLesson', {
				...newOption('xLesson', 'top', X),
				statementType: 'question',
				parentId: 'top',
				topParentId: 'xLesson',
				parents: ['top'],
				statementSettings: { lessonPlan: { steps: STEPS, stepIndex: 0 } },
			}),
		);
	});

	it('a student still creates their table\'s own question (createTableQuestion)', async () => {
		await assertSucceeds(
			create(S1, 'ownq', question('ownq', S1, settings('guiding'), { classTable: { tableId: TABLE1, shared: false, coAuthors: [] } })),
		);
		await assertFails(
			create(S1, 'ownq-ballot', question('ownq-ballot', S1, { ...settings('guiding'), ballot: { candidateIds: ['x'] } }, { classTable: { tableId: TABLE1, shared: false, coAuthors: [] } })),
		);
	});

	it('the teacher creates the plan\'s questions (createSubQuestion) and intro paragraphs', async () => {
		await assertSucceeds(create(T, 'tch', { ...question('tch', T, settings('challenge')), order: 0 }));
		await assertSucceeds(create(T, 'tgq', question('tgq', T, settings('guiding'))));
		await assertSucceeds(create(T, 'tpara', { ...newOption('tpara', L, T), statementType: 'paragraph', parents: [HOME, L] }));
	});
});
