jest.unmock('valibot'); // the setup file mocks it; these tests need real validation

import { safeParse } from 'valibot';
import { QuestionType, StatementType } from '../../TypeEnums';
import { SourceApp } from '../../engagement/SourceApp';
import { toolOfStatement } from '../../event/processToolRegistry';
import type { OrganizationActivity } from '../../organization/Organization';
import type { Statement } from '../../statement/StatementTypes';
import {
	STUDIO_PROCESS_MAX_NAME_CHARS,
	STUDIO_STAGE_ID_PATTERN,
	StudioProcessSchema,
	legacyStageId,
	type StudioProcess,
	type StudioProcessStage,
} from '../StudioProcess';
import {
	STUDIO_PROCESS_DEFAULT_NAME,
	absorbedActivityIds,
	invalidSourceIds,
	reconcileProcess,
	heldTools,
	stageStateFromRunState,
	stageTools,
	toolOfRef,
	withTools,
} from '../studioProcessLogic';

function statementOf(overrides: Partial<Statement> = {}): Statement {
	return {
		statementId: 's1',
		statement: 'title',
		creatorId: 'u1',
		creator: { uid: 'u1', displayName: 'U', isAnonymous: false },
		parentId: 'top',
		topParentId: 's1',
		statementType: StatementType.question,
		createdAt: 10,
		lastUpdate: 20,
		consensus: 0,
		...overrides,
	} as Statement;
}

function stageOf(stageId: string, overrides: Partial<StudioProcessStage> = {}): StudioProcessStage {
	return {
		stageId,
		name: stageId,
		tool: 'main',
		state: 'planned',
		sourceStageIds: [],
		keyNumbers: [],
		activities: [],
		outsideLinks: [],
		...overrides,
	};
}

function processOf(stages: StudioProcessStage[], overrides: Partial<StudioProcess> = {}): StudioProcess {
	return {
		processDocId: 'org1--top1',
		organizationId: 'org1',
		processId: 'top1',
		name: 'Stored',
		goal: 'goal',
		status: 'planning',
		stages,
		activityIds: stages.flatMap((s) => s.activities.map((a) => a.activityId)),
		createdBy: 'admin',
		createdAt: 1,
		lastUpdate: 2,
		version: 3,
		...overrides,
	};
}

function refTo(activityId: string): StudioProcessStage['activities'][number] {
	return { kind: 'statement', activityId, statementId: activityId, title: 't', addedBy: 'a', addedAt: 1 };
}

const top = statementOf({
	statementId: 'top1',
	statement: 'Board title',
	organizationId: 'org1',
	parentId: 'top',
	creatorId: 'owner',
	createdAt: 5,
	lastUpdate: 6,
});

function child(id: string, overrides: Partial<Statement> = {}): Statement {
	return statementOf({ statementId: id, statement: `child ${id}`, parentId: 'top1', ...overrides });
}

const threeChildren: Statement[] = [
	child('c-closed', {
		order: 3,
		statementSettings: { questionStatus: 'closed' },
		questionSettings: { questionType: QuestionType.massConsensus },
	} as unknown as Partial<Statement>),
	child('c-doc', { order: 1, statementType: StatementType.document, signSettings: { isHidden: true } } as unknown as Partial<Statement>),
	child('c-join', { order: 2, sourceApp: SourceApp.JOIN }),
];

const link: OrganizationActivity = {
	activityId: 'org1--sv1',
	organizationId: 'org1',
	statementId: 'sv1',
	label: '',
	statementTitle: 'Head question',
	addedBy: 'consultant',
	addedByDisplayName: 'C',
	addedAt: 7,
	lastUpdate: 8,
};

describe('reconcileProcess, legacy (nothing stored)', () => {
	it('derives one stage per child of an owned top, in order, with tool and state', () => {
		const result = reconcileProcess(null, { top, children: threeChildren, link: null });

		expect(result.processDocId).toBe('org1--top1');
		expect(result.processId).toBe('top1');
		expect(result.name).toBe('Board title');
		expect(result.goal).toBeUndefined();
		expect(result.version).toBe(0);
		expect(result.createdBy).toBe('owner');
		expect(result.stages.map((s) => s.stageId)).toEqual(['s_c-doc', 's_c-join', 's_c-closed']);
		expect(result.stages.map((s) => s.tool)).toEqual(['sign', 'join', 'massConsensus']);
		expect(result.stages.map((s) => s.state)).toEqual(['planned', 'open', 'closed']);
		expect(result.stages.every((s) => s.purpose === undefined)).toBe(true);
		expect(result.activityIds).toEqual(['c-doc', 'c-join', 'c-closed']);
		expect(result.status).toBe('running');
	});

	it('is planning when every stage is planned or there are none', () => {
		expect(reconcileProcess(null, { top, children: [], link: null }).status).toBe('planning');
		const hiddenDoc = child('d', {
			statementType: StatementType.document,
			signSettings: { isHidden: true },
		} as unknown as Partial<Statement>);

		expect(reconcileProcess(null, { top, children: [hiddenDoc], link: null }).status).toBe('planning');
	});

	it('ignores children that are not activities', () => {
		const option = child('o', { statementType: StatementType.option });
		const result = reconcileProcess(null, { top, children: [option], link: null });

		expect(result.stages).toEqual([]);
	});

	it('gives a linked survey one massConsensus stage of the survey kind', () => {
		const linked = statementOf({ statementId: 'sv1', statement: 'Head question' });
		const result = reconcileProcess(null, {
			top: linked,
			children: [child('ignored')],
			link: { ...link, surveyId: 'survey9', surveyTitle: 'The survey', surveyQuestionIds: ['sv1', 'sv2'] },
		});

		expect(result.processId).toBe('sv1');
		expect(result.organizationId).toBe('org1');
		expect(result.name).toBe('The survey');
		expect(result.stages).toHaveLength(1);
		expect(result.stages[0].tool).toBe('massConsensus');
		expect(result.stages[0].stageId).toBe(legacyStageId('sv1'));
		expect(result.stages[0].activities[0]).toMatchObject({
			kind: 'survey',
			activityId: 'sv1',
			surveyId: 'survey9',
			statementId: 'sv1',
			questionIds: ['sv1', 'sv2'],
		});
	});

	it('gives a linked statement one stage of the statement kind, label winning as the name', () => {
		const linked = statementOf({ statementId: 'sv1', statement: 'Head question' });
		const result = reconcileProcess(null, { top: linked, children: [], link: { ...link, label: 'Our name' } });

		expect(result.name).toBe('Our name');
		expect(result.stages[0].activities[0]).toMatchObject({ kind: 'statement', statementId: 'sv1' });
	});
});

describe('reconcileProcess, stored', () => {
	it('appends a derived trailing stage for a child no stage references', () => {
		const stored = processOf([stageOf('stage_aaa', { activities: [refTo('c-doc')] })]);
		const result = reconcileProcess(stored, { top, children: threeChildren, link: null });

		expect(result.stages.map((s) => s.stageId)).toEqual(['stage_aaa', 's_c-join', 's_c-closed']);
		expect(result.activityIds).toEqual(['c-doc', 'c-join', 'c-closed']);
		expect(result.name).toBe('Stored');
		expect(result.goal).toBe('goal');
		expect(result.version).toBe(3);
	});

	it('ignores detached activities', () => {
		const stored = processOf([], { detachedActivityIds: ['c-join', 'c-closed', 'c-doc'] });
		const result = reconcileProcess(stored, { top, children: threeChildren, link: null });

		expect(result.stages).toEqual([]);
	});

	it('derives an activity under another id when s_X belongs to a stage that no longer holds X', () => {
		const stored = processOf([stageOf('s_c-join')]);
		const result = reconcileProcess(stored, { top, children: [child('c-join', { sourceApp: SourceApp.JOIN })], link: null });

		expect(result.stages).toHaveLength(2);
		expect(result.stages[1].stageId).not.toBe('s_c-join');
		expect(result.stages[1].stageId).toMatch(STUDIO_STAGE_ID_PATTERN);
		expect(result.activityIds).toEqual(['c-join']);
	});

	it('de-dupes duplicate children so no two stages share an activity', () => {
		const twice = [child('c-join', { sourceApp: SourceApp.JOIN }), child('c-join', { sourceApp: SourceApp.JOIN })];
		const result = reconcileProcess(null, { top, children: twice, link: null });

		expect(result.stages).toHaveLength(1);
		expect(new Set(result.stages.map((s) => s.stageId)).size).toBe(result.stages.length);
	});

	it('is idempotent: reconciling its own output changes nothing', () => {
		const first = reconcileProcess(null, { top, children: threeChildren, link: null });
		const second = reconcileProcess(first, { top, children: threeChildren, link: null });

		expect(second.stages).toEqual(first.stages);
		expect(second.activityIds).toEqual(first.activityIds);
	});

	it('output always passes the schema, for a 600-char or empty title, owned and linked', () => {
		const long = repeat600();
		const owned = (title: string): StudioProcess =>
			reconcileProcess(null, {
				top: statementOf({ statementId: 'top1', statement: title, organizationId: 'org1' }),
				children: [child('c1', { statement: title, sourceApp: SourceApp.JOIN })],
				link: null,
			});
		const linked = (title: string, surveyId?: string): StudioProcess =>
			reconcileProcess(null, {
				top: statementOf({ statementId: 'sv1', statement: title }),
				children: [],
				link: { ...link, statementTitle: title, surveyId, surveyTitle: surveyId ? title : undefined },
			});

		for (const title of [long, '', '   ']) {
			for (const doc of [owned(title), linked(title), linked(title, 'survey1')]) {
				expect(safeParse(StudioProcessSchema, doc).success).toBe(true);
				expect(doc.name.length).toBeGreaterThan(0);
				expect(doc.name.length).toBeLessThanOrEqual(STUDIO_PROCESS_MAX_NAME_CHARS);
			}
		}
		expect(owned('').name).toBe(STUDIO_PROCESS_DEFAULT_NAME);
	});

	it('never derives the status as ended', () => {
		const ended = processOf([], { status: 'goalReached', endedAt: 9 });
		const result = reconcileProcess(ended, { top, children: threeChildren, link: null });

		expect(result.status).toBe('goalReached');
		expect(
			reconcileProcess(null, { top, children: threeChildren, link: null }).status,
		).not.toMatch(/goal/);
	});

	it('does not re-derive the linked item once a stage holds it', () => {
		const linked = statementOf({ statementId: 'sv1', statement: 'Head question' });
		const stored = processOf([stageOf('stage_aaa', { activities: [refTo('sv1')] })], { processId: 'sv1' });
		const result = reconcileProcess(stored, { top: linked, children: [], link });

		expect(result.stages).toHaveLength(1);
	});
});

describe('toolOfStatement', () => {
	it('classifies each tool', () => {
		expect(
			toolOfStatement(statementOf({ statementSettings: { lessonPlan: { steps: [] } } } as unknown as Partial<Statement>)),
		).toBe('class');
		expect(toolOfStatement(statementOf({ statementType: StatementType.document }))).toBe('sign');
		expect(toolOfStatement(statementOf({ statementType: StatementType.option, isDocument: true }))).toBe('sign');
		expect(toolOfStatement(statementOf({ sourceApp: SourceApp.JOIN }))).toBe('join');
		expect(
			toolOfStatement(statementOf({ questionSettings: { questionType: QuestionType.massConsensus } } as unknown as Partial<Statement>)),
		).toBe('massConsensus');
		expect(toolOfStatement(statementOf())).toBe('main');
	});

	it('checks a Class lesson before Join, and a document before Join', () => {
		expect(
			toolOfStatement(
				statementOf({ sourceApp: SourceApp.JOIN, statementSettings: { lessonPlan: {} } } as unknown as Partial<Statement>),
			),
		).toBe('class');
		expect(toolOfStatement(statementOf({ sourceApp: SourceApp.JOIN, isDocument: true }))).toBe('sign');
	});

	it('does not treat a class home as a lesson', () => {
		expect(
			toolOfStatement(
				statementOf({ statementSettings: { classHome: true, lessonPlan: {} } } as unknown as Partial<Statement>),
			),
		).toBe('main');
	});
});

describe('stageStateFromRunState', () => {
	it('maps run state to stage state', () => {
		expect(stageStateFromRunState('queued')).toBe('planned');
		expect(stageStateFromRunState('open')).toBe('open');
		expect(stageStateFromRunState('frozen')).toBe('open');
		expect(stageStateFromRunState('closed')).toBe('closed');
	});
});

describe('invalidSourceIds', () => {
	const stages = [
		stageOf('stage_one'),
		stageOf('stage_two', { state: 'skipped' }),
		stageOf('stage_three', { sourceStageIds: ['stage_one', 'stage_two', 'stage_gone', 'stage_four', 'stage_three'] }),
		stageOf('stage_four'),
	];
	const process = processOf(stages);

	it('flags later, skipped, missing and self sources only', () => {
		expect(invalidSourceIds(process, 'stage_three')).toEqual([
			'stage_two',
			'stage_gone',
			'stage_four',
			'stage_three',
		]);
	});

	it('returns nothing for a valid stage or an unknown stage', () => {
		expect(invalidSourceIds(process, 'stage_one')).toEqual([]);
		expect(invalidSourceIds(process, 'nope')).toEqual([]);
	});
});

describe('absorbedActivityIds', () => {
	it('collects activities held by another process, never a process by itself', () => {
		const own = processOf([stageOf('stage_own', { activities: [refTo('top1')] })]);
		const big = processOf([stageOf('stage_big', { activities: [refTo('sv1'), refTo('x')] })], {
			processId: 'big',
		});
		const absorbed = absorbedActivityIds([own, big]);

		expect(absorbed.has('sv1')).toBe(true);
		expect(absorbed.has('x')).toBe(true);
		expect(absorbed.has('top1')).toBe(false);
	});

	it('absorbs a one-stage process listed beside the bigger one', () => {
		const small = processOf([stageOf('stage_s', { activities: [refTo('sv1')] })], { processId: 'sv1' });
		const big = processOf([stageOf('stage_b', { activities: [refTo('sv1')] })], { processId: 'big' });

		expect(absorbedActivityIds([small, big]).has('sv1')).toBe(true);
		expect(absorbedActivityIds([small]).has('sv1')).toBe(false);
	});
});

function repeat600(): string {
	return 'x'.repeat(600);
}

describe('legacyStageId', () => {
	it('keeps s_{id} when it is a valid stage id', () => {
		expect(legacyStageId('abc123')).toBe('s_abc123');
	});

	it('falls back to a short stable hash for long or odd ids, always valid', () => {
		const long = 'a'.repeat(60);
		const odd = 'weird id/with:chars';

		for (const id of [long, odd, 'x']) {
			expect(legacyStageId(id)).toMatch(STUDIO_STAGE_ID_PATTERN);
			expect(legacyStageId(id)).toBe(legacyStageId(id));
		}
		expect(legacyStageId(long)).not.toBe(legacyStageId(odd));
	});
});

describe('stageTools', () => {
	const base = { activities: [] as StudioProcessStage['activities'] };
	const tableRef: StudioProcessStage['activities'][number] = {
		kind: 'tableAssignment',
		activityId: 't1',
		tableAssignmentId: 't1',
		title: 'T',
		addedBy: 'u',
		addedAt: 1,
	};
	const joinRef: StudioProcessStage['activities'][number] = {
		kind: 'statement',
		activityId: 'j1',
		statementId: 'j1',
		title: 'J',
		addedBy: 'u',
		addedAt: 1,
		tool: 'join',
	};

	it('reads a legacy stage that has only `tool`', () => {
		expect(stageTools({ ...base, tool: 'sign' })).toEqual(['sign']);
	});

	it('prefers `tools` and adds the tools its activities name', () => {
		expect(stageTools({ ...base, tools: ['tables'], activities: [tableRef, joinRef] })).toEqual([
			'tables',
			'join',
		]);
	});

	it('lets a lookup give a hintless statement its tool', () => {
		const hintless = { ...joinRef, tool: undefined };

		expect(stageTools({ tools: ['main'], activities: [hintless] }, () => 'join')).toEqual([
			'main',
			'join',
		]);
	});

	it('is never empty', () => {
		expect(stageTools({ ...base })).toEqual(['main']);
	});

	it('derives tools for a derived legacy stage and withTools keeps tool = tools[0]', () => {
		const result = reconcileProcess(null, {
			top: statementOf({ statementId: 'top' }),
			children: [statementOf({ statementId: 'c1', sourceApp: SourceApp.JOIN })],
			link: null,
		});

		expect(result.stages[0].tools).toEqual(['join']);
		const stage = withTools(result.stages[0], ['tables', 'join', 'tables']);
		expect(stage.tools).toEqual(['tables', 'join']);
		expect(stage.tool).toBe('tables');
	});

	it('heldTools: the tools activities run on, falling back to the stage first tool', () => {
		const hintless = { ...joinRef, tool: undefined };

		expect(heldTools({ tools: ['tables', 'join'], activities: [tableRef, joinRef] })).toEqual([
			'tables',
			'join',
		]);
		expect(heldTools({ tool: 'sign', activities: [hintless] })).toEqual(['sign']);
		expect(heldTools({ tools: ['tables', 'join'], activities: [] })).toEqual([]);
	});

	it('toolOfRef reads the hint, else the kind', () => {
		expect(toolOfRef(tableRef)).toBe('tables');
		expect(toolOfRef({ ...joinRef, tool: undefined })).toBeUndefined();
		expect(toolOfRef(joinRef)).toBe('join');
	});
});
