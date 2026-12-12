import { Collections, StatementType, type Evaluation, type Statement } from '@freedi/shared-types';
import { createFakeFirestore, type FakeData } from './fakeFirestore';

jest.mock('firebase-functions', () => ({
	logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() },
}));

let fakeData: FakeData = {};
jest.mock('firebase-admin/firestore', () => ({
	getFirestore: () => createFakeFirestore(fakeData),
}));

import { buildPrivacyExport } from '../builder';

/** 22:30 on 9.12.2026 in Israel (UTC+2). */
const SPLIT = Date.parse('2026-12-09T22:30:00+02:00');
const MINUTE = 60_000;

function statement(id: string, parentId: string, fields: Partial<Statement> = {}): Statement {
	return {
		statementId: id,
		parentId,
		topParentId: 'root',
		statement: `text ${id}`,
		statementType: StatementType.option,
		creatorId: `author-${id}`,
		createdAt: SPLIT - MINUTE,
		...fields,
	} as Statement;
}

function question(id: string, parentId: string, fields: Partial<Statement> = {}): Statement {
	return statement(id, parentId, { statementType: StatementType.question, ...fields });
}

/** `castAt` is the document's creation; `updatedAt` is later, as after a changed vote. */
function vote(uid: string, option: Statement, value: number, castAt: number): Evaluation {
	return {
		evaluationId: `${uid}--${option.statementId}`,
		evaluatorId: uid,
		evaluator: { uid },
		statementId: option.statementId,
		parentId: option.parentId,
		evaluation: value,
		updatedAt: castAt + 100 * MINUTE,
		__createTime: castAt,
	} as unknown as Evaluation;
}

const a1 = statement('a1', 'sub1', {
	evaluation: { agreement: 0.5972, sumEvaluations: 3, numberOfEvaluators: 4 },
} as Partial<Statement>);
const a2 = statement('a2', 'sub1', { hide: true, createdAt: SPLIT });
const b1 = statement('b1', 'sub2');
const deep = statement('deep', 'nested');

const statements = [
	question('root', 'top', { topParentId: 'root' }),
	question('sub1', 'root'),
	question('sub2', 'root', { hide: true }),
	question('nested', 'a1'),
	a1,
	a2,
	b1,
	deep,
];
const evaluations = [
	vote('u1', a1, 1, SPLIT - 2 * MINUTE),
	vote('u2', a1, 1, SPLIT - MINUTE),
	vote('u3', a1, 1, SPLIT - 1),
	vote('u4', a1, 0, SPLIT),
	vote('u1', a2, -1, SPLIT + MINUTE),
	vote('u5', b1, 0.5, SPLIT + MINUTE),
	vote('u6', deep, 1, SPLIT + MINUTE),
];

beforeEach(() => {
	fakeData = {
		[Collections.statements]: statements as unknown as FakeData[string],
		[Collections.evaluations]: evaluations as unknown as FakeData[string],
		[Collections.userDemographicQuestions]: [],
		[Collections.usersData]: [],
	};
});

describe('buildPrivacyExport: question → sub-questions → options', () => {
	it('counts each person once across all levels', async () => {
		const result = await buildPrivacyExport({ statementId: 'root' });

		expect(result.metadata.totalEvaluators).toBe(6);
		expect(result.metadata.questionCount).toBe(4);
		expect(result.metadata.totalRecords).toBe(4);
		expect(result.participation.evaluatedCount).toBe(6);
		expect(result.participation.suggestedCount).toBe(4);
		expect(result.participation.totalParticipants).toBe(10);
		expect(result.anonymizedEvaluations).toHaveLength(7);
	});

	it('exports every option, hidden ones and options of hidden questions included', async () => {
		const { optionEvaluations } = await buildPrivacyExport({ statementId: 'root' });

		expect(
			optionEvaluations.map(({ statementId, parentId, hide }) => [statementId, parentId, hide]),
		).toEqual([
			['a1', 'sub1', false],
			['a2', 'sub1', true],
			['b1', 'sub2', false],
			['deep', 'nested', false],
		]);
	});

	it('gives an option its statistics, creation time and stored consensus', async () => {
		const { optionEvaluations } = await buildPrivacyExport({ statementId: 'root' });

		expect(optionEvaluations[0]).toMatchObject({
			numberOfEvaluators: 4,
			averageEvaluation: 0.75,
			numberOfProEvaluators: 3,
			numberOfConEvaluators: 0,
			consensus: 0.5972,
			createdAt: SPLIT - MINUTE,
		});
		expect(optionEvaluations[0].standardDeviation).toBeCloseTo(Math.sqrt(0.75 - 0.75 ** 2), 10);
	});

	it('lists each question with its own participation', async () => {
		const { questions } = await buildPrivacyExport({ statementId: 'root' });

		expect(
			questions.map((q) => [q.statementId, q.depth, q.hide, q.participation.evaluatedCount]),
		).toEqual([
			['root', 0, false, 0],
			['sub1', 1, false, 4],
			['sub2', 1, true, 1],
			['nested', 2, false, 1],
		]);
	});

	it('uses a sub-question’s own N for its options only', async () => {
		fakeData[Collections.statements] = statements.map((s) =>
			s.statementId === 'sub1' ? { ...s, evaluationSettings: { targetPopulation: 4 } } : s,
		) as unknown as FakeData[string];
		const { optionEvaluations, questions, metadata } = await buildPrivacyExport({
			statementId: 'root',
		});

		// A census of 4: no sampling penalty, so agreement is the plain mean.
		expect(optionEvaluations[0].agreement).toBeCloseTo(0.75, 10);
		expect(questions[1].stakeholderCount).toBe(4);
		expect(questions[2].stakeholderCount).toBeUndefined();
		expect(metadata.stakeholderCount).toBeUndefined();
		expect(metadata.fpcApplied).toBe(true);
	});

	it('counts evaluations and suggestions around a chosen moment, by first cast time', async () => {
		const result = await buildPrivacyExport({ statementId: 'root', splitAt: SPLIT });

		expect(result.activity.split).toEqual({
			at: '2026-12-09T20:30:00.000Z',
			evaluationsBefore: 3,
			evaluationsAfter: 4,
			suggestionsBefore: 3,
			suggestionsAfter: 1,
		});
		expect(result.questions[1].activity.split).toMatchObject({
			evaluationsBefore: 3,
			evaluationsAfter: 2,
		});
		expect(result.optionEvaluations[0].activity.split).toMatchObject({
			evaluationsBefore: 3,
			evaluationsAfter: 1,
		});
	});

	it('never exports a time or a person for a single evaluation', async () => {
		const result = await buildPrivacyExport({ statementId: 'root', splitAt: SPLIT });

		for (const row of result.anonymizedEvaluations ?? []) {
			expect(Object.keys(row).sort()).toEqual(['evaluationValue', 'statementId', 'statementText']);
		}
		expect(JSON.stringify(result)).not.toMatch(/"u[1-6]|castAt|updatedAt|author-/);
		// b1 has one voter: the count is there, the period is not.
		expect(result.optionEvaluations[2].activity).toMatchObject({
			totalEvaluations: 1,
			evaluationPeriods: [],
			periodsWithheld: true,
		});
	});
});
