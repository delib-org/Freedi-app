jest.unmock('valibot'); // the setup file mocks it; these tests need real validation

import { safeParse } from 'valibot';
import {
	STUDIO_PROCESS_MAX_ACTIVITIES_PER_STAGE,
	STUDIO_PROCESS_MAX_AUDIENCE_CHARS,
	STUDIO_PROCESS_MAX_GOAL_CHARS,
	STUDIO_PROCESS_MAX_KEY_NUMBERS_PER_STAGE,
	STUDIO_PROCESS_MAX_LEARNED_CHARS,
	STUDIO_PROCESS_MAX_NAME_CHARS,
	STUDIO_PROCESS_MAX_OUTSIDE_LINKS_PER_STAGE,
	STUDIO_PROCESS_MAX_PROCESSING_NOTE_CHARS,
	STUDIO_PROCESS_MAX_SOURCES_PER_STAGE,
	STUDIO_PROCESS_MAX_STAGES,
	StudioProcessActivityRefSchema,
	StudioProcessSchema,
	StudioProcessStageSchema,
	getStudioProcessDocId,
	legacyStageId,
	type StudioProcess,
	type StudioProcessStage,
} from '../StudioProcess';
import {
	StudioProcessCreateRequestSchema,
	StudioProcessLinkActivityRequestSchema,
	StudioProcessResolveRefRequestSchema,
	StudioProcessStageSaveRequestSchema,
	StudioProcessUpdateRequestSchema,
} from '../studioProcessCallables';
import { OrganizationActivitySchema } from '../../organization/Organization';

function stage(overrides: Partial<StudioProcessStage> = {}): StudioProcessStage {
	return {
		stageId: 'stage_001',
		name: 'Collect',
		tool: 'massConsensus',
		state: 'planned',
		sourceStageIds: [],
		keyNumbers: [],
		activities: [],
		outsideLinks: [],
		...overrides,
	};
}

function processDoc(overrides: Partial<StudioProcess> = {}): StudioProcess {
	return {
		processDocId: 'org1--p1',
		organizationId: 'org1',
		processId: 'p1',
		name: 'Process',
		status: 'planning',
		stages: [],
		activityIds: [],
		createdBy: 'u1',
		createdAt: 1,
		lastUpdate: 1,
		version: 0,
		...overrides,
	};
}

const isValid = (schema: Parameters<typeof safeParse>[0], input: unknown): boolean =>
	safeParse(schema, input).success;
const repeat = (count: number, char = 'x'): string => char.repeat(count);

describe('ids', () => {
	it('builds the doc id and the legacy stage id', () => {
		expect(getStudioProcessDocId('org1', 'p1')).toBe('org1--p1');
		expect(legacyStageId('abc123')).toBe('s_abc123');
	});
});

describe('StudioProcessSchema', () => {
	it('accepts a legacy process with no goal and no purpose', () => {
		expect(isValid(StudioProcessSchema, processDoc({ stages: [stage()] }))).toBe(true);
	});

	it('rejects an unknown status, including "ended"', () => {
		expect(isValid(StudioProcessSchema, processDoc({ status: 'ended' as never }))).toBe(false);
	});

	it('rejects a non-number timestamp', () => {
		expect(isValid(StudioProcessSchema, { ...processDoc(), createdAt: 'now' })).toBe(false);
	});

	it('limits the stage count', () => {
		const make = (count: number): StudioProcess =>
			processDoc({
				stages: Array.from({ length: count }, (_, i) => stage({ stageId: `stage_${i + 100}` })),
			});

		expect(isValid(StudioProcessSchema, make(STUDIO_PROCESS_MAX_STAGES))).toBe(true);
		expect(isValid(StudioProcessSchema, make(STUDIO_PROCESS_MAX_STAGES + 1))).toBe(false);
	});

	it('limits the goal length', () => {
		const goal = (n: number): StudioProcess => processDoc({ goal: repeat(n) });

		expect(isValid(StudioProcessSchema, goal(STUDIO_PROCESS_MAX_GOAL_CHARS))).toBe(true);
		expect(isValid(StudioProcessSchema, goal(STUDIO_PROCESS_MAX_GOAL_CHARS + 1))).toBe(false);
	});

	it('limits the name length', () => {
		const name = (n: number): StudioProcess => processDoc({ name: repeat(n) });

		expect(isValid(StudioProcessSchema, name(STUDIO_PROCESS_MAX_NAME_CHARS))).toBe(true);
		expect(isValid(StudioProcessSchema, name(STUDIO_PROCESS_MAX_NAME_CHARS + 1))).toBe(false);
	});
});

describe('StudioProcessStageSchema tools', () => {
	it('accepts a legacy stage with only `tool`, one with only `tools`, and both', () => {
		const legacy = { ...stage() } as Partial<StudioProcessStage>;
		delete legacy.tool;

		expect(isValid(StudioProcessStageSchema, { ...legacy, tool: 'join' })).toBe(true);
		expect(isValid(StudioProcessStageSchema, { ...legacy, tools: ['tables', 'join'] })).toBe(true);
		expect(
			isValid(StudioProcessStageSchema, { ...legacy, tool: 'tables', tools: ['tables', 'join'] }),
		).toBe(true);
	});

	it('rejects empty or unknown `tools`', () => {
		expect(isValid(StudioProcessStageSchema, stage({ tools: [] }))).toBe(false);
		expect(isValid(StudioProcessStageSchema, stage({ tools: ['email' as never] }))).toBe(false);
	});

	it('accepts a tool hint on a stored ref and a hintless legacy ref', () => {
		const ref = {
			kind: 'statement',
			activityId: 'a',
			statementId: 'a',
			title: 'A',
			addedBy: 'u',
			addedAt: 1,
		};

		expect(isValid(StudioProcessActivityRefSchema, ref)).toBe(true);
		expect(isValid(StudioProcessActivityRefSchema, { ...ref, tool: 'join' })).toBe(true);
		expect(isValid(StudioProcessActivityRefSchema, { ...ref, tool: 'x' })).toBe(false);
	});

	it('accepts `tools` and a ref tool hint in the callables', () => {
		expect(
			isValid(StudioProcessStageSaveRequestSchema, {
				organizationId: 'o',
				processId: 'p',
				stageId: 'stage_001',
				stage: { tools: ['tables', 'join'] },
			}),
		).toBe(true);
		expect(
			isValid(StudioProcessLinkActivityRequestSchema, {
				organizationId: 'o',
				processId: 'p',
				stageId: 'stage_001',
				refs: [{ kind: 'statement', id: 'x', tool: 'join' }],
			}),
		).toBe(true);
		expect(
			isValid(StudioProcessResolveRefRequestSchema, {
				organizationId: 'o',
				refs: [{ kind: 'statement', id: 'x', tool: null }],
			}),
		).toBe(true);
	});
});

describe('StudioProcessStageSchema', () => {
	it('accepts the stage id pattern and rejects others', () => {
		expect(isValid(StudioProcessStageSchema, stage({ stageId: 'abc_12-' }))).toBe(true);
		expect(isValid(StudioProcessStageSchema, stage({ stageId: 'abc' }))).toBe(false);
		expect(isValid(StudioProcessStageSchema, stage({ stageId: 'has space' }))).toBe(false);
		expect(isValid(StudioProcessStageSchema, stage({ stageId: repeat(41) }))).toBe(false);
	});

	it('rejects an unknown purpose, tool or state', () => {
		expect(isValid(StudioProcessStageSchema, stage({ purpose: 'vote' as never }))).toBe(false);
		expect(isValid(StudioProcessStageSchema, stage({ tool: 'email' as never }))).toBe(false);
		expect(isValid(StudioProcessStageSchema, stage({ state: 'live' as never }))).toBe(false);
	});

	it('limits sources', () => {
		const sources = (n: number): string[] =>
			Array.from({ length: n }, (_, i) => `stage_${i + 100}`);

		expect(
			isValid(
				StudioProcessStageSchema,
				stage({ sourceStageIds: sources(STUDIO_PROCESS_MAX_SOURCES_PER_STAGE) }),
			),
		).toBe(true);
		expect(
			isValid(
				StudioProcessStageSchema,
				stage({ sourceStageIds: sources(STUDIO_PROCESS_MAX_SOURCES_PER_STAGE + 1) }),
			),
		).toBe(false);
	});

	it('limits typed key numbers', () => {
		const numbers = (n: number): StudioProcessStage['keyNumbers'] =>
			Array.from({ length: n }, (_, i) => ({ id: `k${i}`, caption: 'c', value: i }));

		expect(
			isValid(
				StudioProcessStageSchema,
				stage({ keyNumbers: numbers(STUDIO_PROCESS_MAX_KEY_NUMBERS_PER_STAGE) }),
			),
		).toBe(true);
		expect(
			isValid(
				StudioProcessStageSchema,
				stage({ keyNumbers: numbers(STUDIO_PROCESS_MAX_KEY_NUMBERS_PER_STAGE + 1) }),
			),
		).toBe(false);
	});

	it('limits outside links', () => {
		const links = (n: number): StudioProcessStage['outsideLinks'] =>
			Array.from({ length: n }, (_, i) => ({
				id: `l${i}`,
				kind: 'link' as const,
				label: 'x',
				url: 'https://example.com',
				addedBy: 'u1',
				addedAt: 1,
			}));

		expect(
			isValid(
				StudioProcessStageSchema,
				stage({ outsideLinks: links(STUDIO_PROCESS_MAX_OUTSIDE_LINKS_PER_STAGE) }),
			),
		).toBe(true);
		expect(
			isValid(
				StudioProcessStageSchema,
				stage({ outsideLinks: links(STUDIO_PROCESS_MAX_OUTSIDE_LINKS_PER_STAGE + 1) }),
			),
		).toBe(false);
	});

	it('limits activities per stage', () => {
		const refs = (n: number): StudioProcessStage['activities'] =>
			Array.from({ length: n }, (_, i) => ({
				kind: 'statement' as const,
				activityId: `a${i}`,
				statementId: `a${i}`,
				title: 't',
				addedBy: 'u1',
				addedAt: 1,
			}));

		expect(
			isValid(
				StudioProcessStageSchema,
				stage({ activities: refs(STUDIO_PROCESS_MAX_ACTIVITIES_PER_STAGE) }),
			),
		).toBe(true);
		expect(
			isValid(
				StudioProcessStageSchema,
				stage({ activities: refs(STUDIO_PROCESS_MAX_ACTIVITIES_PER_STAGE + 1) }),
			),
		).toBe(false);
	});

	it('limits the text fields', () => {
		const withText = (patch: Partial<StudioProcessStage>): boolean =>
			isValid(StudioProcessStageSchema, stage(patch));

		expect(withText({ audience: repeat(STUDIO_PROCESS_MAX_AUDIENCE_CHARS) })).toBe(true);
		expect(withText({ audience: repeat(STUDIO_PROCESS_MAX_AUDIENCE_CHARS + 1) })).toBe(false);
		expect(withText({ processingNote: repeat(STUDIO_PROCESS_MAX_PROCESSING_NOTE_CHARS) })).toBe(
			true,
		);
		expect(
			withText({ processingNote: repeat(STUDIO_PROCESS_MAX_PROCESSING_NOTE_CHARS + 1) }),
		).toBe(false);
		expect(withText({ learned: repeat(STUDIO_PROCESS_MAX_LEARNED_CHARS) })).toBe(true);
		expect(withText({ learned: repeat(STUDIO_PROCESS_MAX_LEARNED_CHARS + 1) })).toBe(false);
	});
});

describe('StudioProcessActivityRefSchema', () => {
	const common = { activityId: 'a1', title: 't', addedBy: 'u1', addedAt: 1 };

	it('accepts each kind', () => {
		expect(
			isValid(StudioProcessActivityRefSchema, { ...common, kind: 'statement', statementId: 'a1' }),
		).toBe(true);
		expect(
			isValid(StudioProcessActivityRefSchema, {
				...common,
				kind: 'survey',
				surveyId: 's1',
				statementId: 'a1',
				questionIds: ['a1', 'a2'],
			}),
		).toBe(true);
		expect(
			isValid(StudioProcessActivityRefSchema, {
				...common,
				kind: 'tableAssignment',
				tableAssignmentId: 'a1',
			}),
		).toBe(true);
	});

	it('rejects a ref missing its kind-specific field or of an unknown kind', () => {
		expect(isValid(StudioProcessActivityRefSchema, { ...common, kind: 'statement' })).toBe(false);
		expect(isValid(StudioProcessActivityRefSchema, { ...common, kind: 'file' })).toBe(false);
	});
});

describe('callable requests', () => {
	it('create requires a goal', () => {
		expect(isValid(StudioProcessCreateRequestSchema, { organizationId: 'o', name: 'n' })).toBe(
			false,
		);
		expect(
			isValid(StudioProcessCreateRequestSchema, {
				organizationId: 'o',
				name: 'n',
				goal: 'g',
				alreadyHappened: null,
				processId: null,
			}),
		).toBe(true);
	});

	it('update accepts null as absent for every patch field', () => {
		const patch = {
			name: null,
			goal: null,
			status: null,
			closingNote: null,
			alreadyHappened: null,
			stageOrder: null,
			archived: null,
		};

		expect(
			isValid(StudioProcessUpdateRequestSchema, { organizationId: 'o', processId: 'p', patch }),
		).toBe(true);
	});

	it('stage save accepts null (clear) and omitted (unchanged) fields', () => {
		const base = { organizationId: 'o', processId: 'p', stageId: 'stage_001' };

		expect(
			isValid(StudioProcessStageSaveRequestSchema, {
				...base,
				stage: { purpose: null, audience: null, startsAt: null, name: 'x' },
				position: null,
			}),
		).toBe(true);
		expect(
			isValid(StudioProcessStageSaveRequestSchema, { ...base, stage: {}, position: 2 }),
		).toBe(true);
		expect(
			isValid(StudioProcessStageSaveRequestSchema, { ...base, stage: { state: 'live' } }),
		).toBe(false);
	});

	it('resolve and link take 1 to 40 refs', () => {
		const refs = (n: number): Array<{ kind: 'statement'; id: string }> =>
			Array.from({ length: n }, (_, i) => ({ kind: 'statement' as const, id: `id${i}` }));
		const resolve = (n: number): boolean =>
			isValid(StudioProcessResolveRefRequestSchema, { organizationId: 'o', refs: refs(n) });
		const link = (n: number): boolean =>
			isValid(StudioProcessLinkActivityRequestSchema, {
				organizationId: 'o',
				processId: 'p',
				stageId: 'stage_001',
				refs: refs(n).map((ref) => ({ ...ref, label: null })),
				move: null,
			});

		expect(resolve(0)).toBe(false);
		expect(resolve(1)).toBe(true);
		expect(resolve(STUDIO_PROCESS_MAX_ACTIVITIES_PER_STAGE)).toBe(true);
		expect(resolve(STUDIO_PROCESS_MAX_ACTIVITIES_PER_STAGE + 1)).toBe(false);
		expect(link(0)).toBe(false);
		expect(link(STUDIO_PROCESS_MAX_ACTIVITIES_PER_STAGE)).toBe(true);
		expect(link(STUDIO_PROCESS_MAX_ACTIVITIES_PER_STAGE + 1)).toBe(false);
	});
});

describe('OrganizationActivitySchema.viaProcess', () => {
	const link = {
		activityId: 'org1--q1',
		organizationId: 'org1',
		statementId: 'q1',
		statementTitle: 'Q',
		addedBy: 'u1',
		addedByDisplayName: 'U',
		addedAt: 1,
		lastUpdate: 1,
	};

	it('is optional and boolean', () => {
		expect(isValid(OrganizationActivitySchema, link)).toBe(true);
		expect(isValid(OrganizationActivitySchema, { ...link, viaProcess: true })).toBe(true);
		expect(isValid(OrganizationActivitySchema, { ...link, viaProcess: 'yes' })).toBe(false);
	});
});
