import { Statement, StatementSettings } from '@freedi/shared-types';

jest.mock('@/controllers/db/statements/setStatements', () => ({
	createStatement: jest.fn(),
	setStatementToDB: jest.fn(),
	resultsSettingsDefault: {},
	updateStatement: jest.fn(),
}));
jest.mock('@/controllers/db/evaluation/getEvaluation', () => ({ getEvaluations: jest.fn() }));
jest.mock('@/controllers/db/vote/getVotes', () => ({ getVoters: jest.fn() }));
jest.mock('@/controllers/db/subscriptions/subscribeAuthorToAnswer', () => ({
	subscribeAuthorToAnswer: jest.fn(),
}));
jest.mock('@/controllers/db/subscriptions/answerPublished', () => ({
	announceAnswerPublished: jest.fn(),
}));
jest.mock('@/redux/store', () => ({ store: { dispatch: jest.fn(), getState: jest.fn() } }));
jest.mock('@/redux/statements/statementsSlice', () => ({ setStatement: jest.fn() }));

import { getStatementSettings } from '../statementSettingsCont';

const withSettings = (statementSettings?: Partial<StatementSettings>) =>
	({ statementId: 'q1', statementSettings }) as Statement;

describe('getStatementSettings: enableAIImprovement (phrasing help)', () => {
	it('reads "never set" as on', () => {
		expect(getStatementSettings(withSettings()).enableAIImprovement).toBe(true);
		expect(getStatementSettings(withSettings({})).enableAIImprovement).toBe(true);
	});

	it('reads an explicit false as off, and true as on', () => {
		expect(
			getStatementSettings(withSettings({ enableAIImprovement: false })).enableAIImprovement,
		).toBe(false);
		expect(
			getStatementSettings(withSettings({ enableAIImprovement: true })).enableAIImprovement,
		).toBe(true);
	});

	it('keeps the other switches off when never set', () => {
		expect(getStatementSettings(withSettings({})).enableSimilaritiesSearch).toBe(false);
	});
});
