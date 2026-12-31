import { PlatformApp, QuestionType, SourceApp, StatementType } from '../index';
import { ancestorIdsOf, appOfContext, appOfStatement } from '../index';
import type { ActivityStatement } from '../index';

const statement = (fields: Partial<ActivityStatement> = {}): ActivityStatement =>
	({ statementId: 's', parentId: 'top', ...fields }) as ActivityStatement;

const lesson = statement({
	statementType: StatementType.question,
	statementSettings: { lessonPlan: {} } as ActivityStatement['statementSettings'],
});
const surveyQuestion = statement({
	statementType: StatementType.question,
	sourceApp: SourceApp.MAIN,
	questionSettings: {
		questionType: QuestionType.massConsensus,
	} as ActivityStatement['questionSettings'],
});
const document = statement({ statementType: StatementType.option, isDocument: true });
const group = statement({ statementType: StatementType.group, sourceApp: SourceApp.MAIN });

describe('appOfContext', () => {
	it('is Main for a plain discussion', () => {
		expect(appOfContext([group])).toBe(PlatformApp.main);
		expect(appOfContext([])).toBe(PlatformApp.main);
	});

	it('takes the nearest container that was built for an app', () => {
		expect(appOfContext([surveyQuestion, document, group])).toBe(PlatformApp.massConsensus);
		expect(appOfContext([document, surveyQuestion])).toBe(PlatformApp.sign);
	});

	it('is Join for a question nobody labelled, once Main labels its own', () => {
		const question = (fields: Partial<ActivityStatement>): ActivityStatement =>
			statement({ statementType: StatementType.question, ...fields });
		const inJoin = question({ createdAt: Date.UTC(2026, 11, 1) });
		const madeInMain = question({ createdAt: Date.UTC(2026, 11, 1), sourceApp: SourceApp.MAIN });

		expect(appOfContext([inJoin])).toBe(PlatformApp.join);
		expect(appOfContext([question({ createdAt: Date.UTC(2025, 11, 29) })])).toBe(PlatformApp.main);
		expect(appOfContext([madeInMain, inJoin])).toBe(PlatformApp.main);
		expect(appOfContext([inJoin, lesson])).toBe(PlatformApp.class);
		expect(appOfStatement(statement({ sourceApp: SourceApp.MAIN }), [inJoin])).toBe(PlatformApp.main);
	});

	it('lets a class win over the questions inside it', () => {
		expect(appOfContext([surveyQuestion, lesson])).toBe(PlatformApp.class);
	});

	it('knows a Flow deliberation by the settings on its top', () => {
		const flow = statement({ statementType: StatementType.question, deliberationConfig: {} });
		const need = statement({ statementType: StatementType.option });
		expect(appOfStatement(need, [statement(), flow])).toBe(PlatformApp.flow);
	});

	it('knows an Agora game by its session', () => {
		expect(appOfContext([statement({ agoraSessionId: 'g' })])).toBe(PlatformApp.agora);
	});
});

describe('appOfStatement', () => {
	it('believes the stamp of the statement over its container', () => {
		const answer = statement({ sourceApp: SourceApp.MAIN, statementType: StatementType.option });
		expect(appOfStatement(answer, [surveyQuestion])).toBe(PlatformApp.main);
	});

	it('falls back to the container when there is no stamp', () => {
		const answer = statement({ statementType: StatementType.option });
		expect(appOfStatement(answer, [surveyQuestion])).toBe(PlatformApp.massConsensus);
		expect(appOfStatement(answer, [lesson])).toBe(PlatformApp.class);
	});

	it('counts what a consultant creates in Studio as Studio', () => {
		expect(appOfStatement(statement({ ...surveyQuestion, organizationId: 'o' }), [])).toBe(
			PlatformApp.studio,
		);
	});
});

describe('ancestorIdsOf', () => {
	it('goes from the parent up to the top, each once', () => {
		const answer = statement({ parentId: 'q', parents: ['home', 'q'], topParentId: 'home' });
		expect(ancestorIdsOf(answer)).toEqual(['q', 'home']);
		expect(ancestorIdsOf(statement({ topParentId: 's' }))).toEqual([]);
	});
});
