import { EvaluationUI, QuestionType, Statement, StatementType } from '@freedi/shared-types';

const createStatementMock = jest.fn();
const setStatementToDBMock = jest.fn();

jest.mock('../setStatements', () => ({
	createStatement: (...a: unknown[]) => createStatementMock(...a),
	setStatementToDB: (...a: unknown[]) => setStatementToDBMock(...a),
}));
jest.mock('@/redux/statements/statementsSlice', () => ({
	deleteStatement: (id: string) => ({ type: 'statements/deleteStatement', payload: id }),
	setStatement: (s: unknown) => ({ type: 'statements/setStatement', payload: s }),
	setStatementSubscription: (s: unknown) => ({ type: 'statements/setSubscription', payload: s }),
}));
jest.mock('@/controllers/db/subscriptions/setSubscriptions', () => ({
	setStatementSubscriptionToDB: jest.fn(async () => undefined),
}));
jest.mock('@/services/notificationService', () => ({
	notificationService: { getPushSubscriptionFields: () => ({ getPushNotification: false }) },
}));
jest.mock('@/controllers/general/helpers', () => ({
	validateStatementTypeHierarchy: () => ({ allowed: true }),
}));
jest.mock('@/controllers/db/researchLogs/researchLogger', () => ({
	logStatementCreation: jest.fn(),
}));

import { createStatementWithSubscription } from '../createStatementWithSubscription';

const user = { uid: 'u1', displayName: 'U', email: '', photoURL: '' };

async function create(statementType: StatementType, stakeholderCount?: number): Promise<Statement> {
	await createStatementWithSubscription({
		newStatementParent: 'top',
		title: 'Where to?',
		newStatement: { statementType },
		newStatementQuestionType: QuestionType.simple,
		currentLanguage: 'en',
		user,
		dispatch: jest.fn(),
		stakeholderCount,
	});

	return setStatementToDBMock.mock.calls[0][0].statement as Statement;
}

describe('createStatementWithSubscription carries the number of stakeholders', () => {
	beforeEach(() => {
		jest.clearAllMocks();
		setStatementToDBMock.mockResolvedValue({ statementId: 's1' });
	});

	it('writes it on a question, in the creation write, beside the evaluation UI', async () => {
		createStatementMock.mockReturnValue({
			statementId: 's1',
			statementType: StatementType.question,
			evaluationSettings: { evaluationUI: EvaluationUI.voting },
		});

		const written = await create(StatementType.question, 5);

		expect(setStatementToDBMock).toHaveBeenCalledTimes(1);
		expect(written.evaluationSettings).toEqual({
			evaluationUI: EvaluationUI.voting,
			targetPopulation: 5,
		});
	});

	it('writes it on a new space, which has no evaluation settings of its own', async () => {
		createStatementMock.mockReturnValue({ statementId: 's1', statementType: StatementType.group });

		const written = await create(StatementType.group, 12);

		expect(written.evaluationSettings).toEqual({
			evaluationUI: EvaluationUI.suggestions,
			targetPopulation: 12,
		});
	});

	it.each([undefined, 0])('writes nothing for %p, so the statement inherits', async (count) => {
		createStatementMock.mockReturnValue({ statementId: 's1', statementType: StatementType.group });

		const written = await create(StatementType.group, count);

		expect(written.evaluationSettings).toBeUndefined();
	});
});
