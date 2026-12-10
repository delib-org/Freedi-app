import { QuestionType, StatementType } from '../../TypeEnums';
import { SourceApp } from '../../engagement/SourceApp';
import type { Statement } from '../../statement/StatementTypes';
import {
	getSignDocumentSettings,
	statementRunState,
	toDocumentRunState,
} from '../activityRunState';

function statementOf(overrides: Partial<Statement>): Statement {
	return {
		statementId: 's1',
		statement: 'title',
		creatorId: 'u1',
		creator: { uid: 'u1', displayName: 'U', isAnonymous: false },
		parentId: 'top',
		topParentId: 's1',
		statementType: StatementType.question,
		createdAt: 1,
		lastUpdate: 1,
		consensus: 0,
		...overrides,
	} as Statement;
}

describe('statementRunState', () => {
	it('treats a question with no questionStatus as open', () => {
		expect(statementRunState(statementOf({}))).toBe('open');
	});

	it('reads questionStatus for questions and Join', () => {
		const frozen = { statementSettings: { questionStatus: 'frozen' } } as Partial<Statement>;
		const closed = { statementSettings: { questionStatus: 'closed' } } as Partial<Statement>;

		expect(statementRunState(statementOf(frozen))).toBe('frozen');
		expect(statementRunState(statementOf({ ...closed, sourceApp: SourceApp.JOIN }))).toBe('closed');
		expect(
			statementRunState(
				statementOf({
					...closed,
					questionSettings: { questionType: QuestionType.massConsensus },
				} as Partial<Statement>),
			),
		).toBe('closed');
	});

	it('reads signSettings for a Sign document', () => {
		const doc = (signSettings: object): Statement =>
			statementOf({ statementType: StatementType.document, signSettings } as Partial<Statement>);

		expect(statementRunState(doc({ isHidden: true }))).toBe('queued');
		expect(statementRunState(doc({ isFrozen: true }))).toBe('frozen');
		expect(statementRunState(doc({ enableSuggestions: false }))).toBe('closed');
		expect(statementRunState(doc({}))).toBe('open');
	});

	it('is open for a statement the registry cannot classify', () => {
		expect(statementRunState(statementOf({ statementType: StatementType.option }))).toBe('open');
	});
});

describe('Sign document settings', () => {
	it('reads only booleans and tolerates a missing map', () => {
		expect(getSignDocumentSettings(statementOf({}))).toEqual({});
		expect(
			getSignDocumentSettings(
				statementOf({ signSettings: { isHidden: 'yes', isFrozen: true } } as Partial<Statement>),
			),
		).toEqual({ isHidden: undefined, isFrozen: true, enableSuggestions: undefined });
	});

	it('maps settings to a run state in priority order', () => {
		expect(toDocumentRunState({ isHidden: true, isFrozen: true })).toBe('queued');
		expect(toDocumentRunState({ isFrozen: true, enableSuggestions: false })).toBe('frozen');
	});
});
