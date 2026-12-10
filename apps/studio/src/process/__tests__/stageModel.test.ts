import { describe, it, expect } from 'vitest';
import type {
	ProcessTool,
	StudioKeyNumber,
	StudioProcessActivityRef,
	StudioProcessStage,
} from '@freedi/shared-types';
import type { StageActivityView } from '@/db/processActivities';
import {
	FILTER_THRESHOLD,
	canCreateInStage,
	creatableTools,
	dependantsOf,
	filterCounts,
	formatStageDates,
	labelUpdates,
	linkInputOf,
	movedOrder,
	narrowActivities,
	neighbours,
	normalizeWebUrl,
	patchOfStage,
	primaryAction,
	refusalKey,
	showsFilter,
	sortByLabel,
	stageHoldsSomething,
	stageKeyNumbers,
	withTypedValue,
} from '../stageModel';

function ref(id: string, label?: string): StudioProcessActivityRef {
	return {
		kind: 'statement',
		activityId: id,
		statementId: id,
		label,
		title: `Title ${id}`,
		addedBy: 'u',
		addedAt: 1,
	};
}

function view(id: string, overrides: Partial<StageActivityView> = {}): StageActivityView {
	return {
		ref: ref(id),
		activityId: id,
		title: `Title ${id}`,
		tool: 'join',
		lookup: 'found',
		runState: 'open',
		numbers: [],
		...overrides,
	};
}

function stage(overrides: Partial<StudioProcessStage> = {}): StudioProcessStage {
	return {
		stageId: 'stage-one',
		name: 'One',
		tool: 'join',
		state: 'planned',
		sourceStageIds: [],
		keyNumbers: [],
		activities: [],
		outsideLinks: [],
		...overrides,
	};
}

const base = {
	state: 'planned' as const,
	tools: ['join'] as ProcessTool[],
	activityCount: 0,
	outsideCount: 0,
	hasLearned: false,
	processAlreadyHappened: false,
};

describe('primaryAction', () => {
	it('planned with no activity: add one, or link it for Tables, Class and past processes', () => {
		expect(primaryAction(base)).toBe('addActivity');
		expect(primaryAction({ ...base, tools: ['tables'] })).toBe('linkActivity');
		expect(primaryAction({ ...base, tools: ['class'] })).toBe('linkActivity');
		expect(primaryAction({ ...base, processAlreadyHappened: true })).toBe('linkActivity');
	});

	it('planned with an activity, or outside the apps with material: open the stage', () => {
		expect(primaryAction({ ...base, activityCount: 1 })).toBe('openStage');
		expect(primaryAction({ ...base, tools: ['outside'], outsideCount: 1 })).toBe('openStage');
	});

	it('outside the apps with nothing yet: add a link or file', () => {
		expect(primaryAction({ ...base, tools: ['outside'] })).toBe('addOutside');
	});

	it('open closes; closed writes what we learned only while it is empty; skipped has none', () => {
		expect(primaryAction({ ...base, state: 'open' })).toBe('closeStage');
		expect(primaryAction({ ...base, state: 'closed' })).toBe('writeLearned');
		expect(primaryAction({ ...base, state: 'closed', hasLearned: true })).toBe('none');
		expect(primaryAction({ ...base, state: 'skipped' })).toBe('none');
	});
});

describe('canCreateInStage', () => {
	it('is offered for the four creatable tools and never on a linked top (risk 6)', () => {
		expect(canCreateInStage(['sign'], false)).toBe(true);
		expect(canCreateInStage(['massConsensus'], false)).toBe(true);
		expect(canCreateInStage(['join'], true)).toBe(false);
		expect(canCreateInStage(['tables'], false)).toBe(false);
		expect(canCreateInStage(['class'], false)).toBe(false);
		expect(canCreateInStage(['outside'], false)).toBe(false);
	});

	it('is offered when any of several tools can be created, and creatableTools names them', () => {
		expect(canCreateInStage(['tables', 'join'], false)).toBe(true);
		expect(canCreateInStage(['tables', 'class'], false)).toBe(false);
		expect(creatableTools(['tables', 'join', 'main', 'outside'])).toEqual(['join', 'main']);
	});

	it('a stage with Tables and Join leads with add; Tables and Class lead with link', () => {
		expect(primaryAction({ ...base, tools: ['tables', 'join'] })).toBe('addActivity');
		expect(primaryAction({ ...base, tools: ['tables', 'class'] })).toBe('linkActivity');
		expect(primaryAction({ ...base, tools: ['tables', 'outside'], outsideCount: 1 })).toBe(
			'openStage',
		);
	});
});

describe('filter and search', () => {
	it('shows only above eight activities', () => {
		expect(showsFilter(FILTER_THRESHOLD)).toBe(false);
		expect(showsFilter(FILTER_THRESHOLD + 1)).toBe(true);
	});

	it('counts by run state and narrows by state and by a word over label and title', () => {
		const items = [
			view('a', { runState: 'open', label: 'שולחן 1 · חינוך' }),
			view('b', { runState: 'closed', label: 'שולחן 2 · תחבורה' }),
			view('c', { runState: 'closed', title: 'Housing' }),
		];

		expect(filterCounts(items)).toMatchObject({ all: 3, open: 1, closed: 2, frozen: 0 });
		expect(narrowActivities(items, 'closed', '').map((i) => i.activityId)).toEqual(['b', 'c']);
		expect(narrowActivities(items, 'all', 'תחבורה').map((i) => i.activityId)).toEqual(['b']);
		expect(narrowActivities(items, 'all', 'housing').map((i) => i.activityId)).toEqual(['c']);
	});

	it('sorts by label in natural number order, unlabelled after, keeping their own order', () => {
		const items = [
			view('x'),
			view('t10', { label: 'Table 10' }),
			view('y'),
			view('t2', { label: 'Table 2' }),
		];

		expect(sortByLabel(items).map((i) => i.activityId)).toEqual(['t2', 't10', 'x', 'y']);
	});
});

describe('refusalKey', () => {
	it('gives each server reason its own plain sentence', () => {
		const reasons = [
			'not-found',
			'not-in-organization',
			'unsupported',
			'not-teacher',
			'not-host',
			'no-questions',
			'wrong-tool',
		];
		const sentences = reasons.map((reason) => refusalKey(reason));

		expect(new Set(sentences).size).toBe(reasons.length);
		expect(refusalKey(undefined)).toBe('That activity cannot be linked.');
	});
});

describe('stageKeyNumbers: live versus typed', () => {
	const live = (caption: string, value: number) => ({
		value,
		caption,
		source: 'live' as const,
		tool: 'join' as const,
	});

	it('adds live numbers of the same caption across activities and keeps typed ones apart', () => {
		const typed: StudioKeyNumber[] = [{ id: 'k1', caption: 'Ballots', value: 78 }];
		const items = [
			view('a', { numbers: [live('Entered', 5)] }),
			view('b', { numbers: [live('Entered', 7)] }),
		];
		const numbers = stageKeyNumbers(items, typed);

		expect(numbers).toEqual([
			{ value: 12, caption: 'Entered', source: 'live', tool: 'join' },
			{ value: 78, caption: 'Ballots', source: 'typed' },
		]);
	});

	it('replaces one typed value by id', () => {
		const typed: StudioKeyNumber[] = [
			{ id: 'k1', caption: 'For', value: 1 },
			{ id: 'k2', caption: 'Against', value: 2 },
		];

		expect(withTypedValue(typed, 'k2', 9)).toEqual([
			{ id: 'k1', caption: 'For', value: 1 },
			{ id: 'k2', caption: 'Against', value: 9 },
		]);
	});
});

describe('labels in one pass', () => {
	it('names only the rows whose label changed, each by its own reference', () => {
		const refs = [ref('a', 'Table 1'), ref('b'), ref('c', 'Table 3')];
		const updates = labelUpdates(refs, { a: 'Table 1', b: ' Table 2 ', c: '' });

		expect(updates).toEqual([
			{ kind: 'statement', id: 'b', label: 'Table 2' },
			{ kind: 'statement', id: 'c', label: '' },
		]);
	});

	it('names a survey and a Tables registration by their own ids', () => {
		const survey: StudioProcessActivityRef = {
			kind: 'survey',
			activityId: 'head',
			surveyId: 'survey_1_x',
			statementId: 'head',
			questionIds: ['head'],
			title: 's',
			addedBy: 'u',
			addedAt: 1,
		};
		const table: StudioProcessActivityRef = {
			kind: 'tableAssignment',
			activityId: 'ta',
			tableAssignmentId: 'ta',
			title: 't',
			addedBy: 'u',
			addedAt: 1,
		};

		expect(linkInputOf(survey, 'S')).toEqual({ kind: 'survey', id: 'survey_1_x', label: 'S' });
		expect(linkInputOf(table, 'T')).toEqual({ kind: 'tableAssignment', id: 'ta', label: 'T' });
	});
});

describe('normalizeWebUrl', () => {
	it('accepts http and https, adds https to a bare address, refuses anything else', () => {
		expect(normalizeWebUrl('https://example.org/a')).toBe('https://example.org/a');
		expect(normalizeWebUrl('example.org/results')).toBe('https://example.org/results');
		expect(normalizeWebUrl('javascript:alert(1)')).toBeNull();
		expect(normalizeWebUrl('mailto:a@b.c')).toBeNull();
		expect(normalizeWebUrl('two words')).toBeNull();
		expect(normalizeWebUrl('  ')).toBeNull();
	});
});

describe('stage helpers', () => {
	it('formats one date, a range, or nothing, with western digits', () => {
		const a = Date.UTC(2026, 2, 12, 12);
		const b = Date.UTC(2026, 2, 14, 12);

		expect(formatStageDates(undefined, undefined, 'he')).toBe('');
		expect(formatStageDates(a, undefined, 'he')).toMatch(/12.*3.*2026/);
		expect(formatStageDates(a, b, 'en')).toContain('–');
		expect(formatStageDates(a, b, 'ar')).toMatch(/^[0-9/.\s–\u200f-]+$/);
	});

	it('moves a stage a step, and stays put at the ends', () => {
		const stages = ['a', 'b', 'c'].map((id) => stage({ stageId: id + '-stage' }));

		expect(movedOrder(stages, 'b-stage', -1)).toEqual(['b-stage', 'a-stage', 'c-stage']);
		expect(movedOrder(stages, 'c-stage', 1)).toEqual(['a-stage', 'b-stage', 'c-stage']);
		expect(neighbours(stages, 'b-stage').next?.stageId).toBe('c-stage');
	});

	it('knows what removing a stage would lose', () => {
		const empty = stage();

		expect(stageHoldsSomething(empty, 0)).toBe(false);
		expect(stageHoldsSomething(empty, 1)).toBe(true);
		expect(stageHoldsSomething(stage({ learned: 'x' }), 0)).toBe(true);
		expect(stageHoldsSomething(stage({ activities: [ref('a')] }), 0)).toBe(true);
	});

	it('finds the stages based on one, and restores a stage from its patch', () => {
		const first = stage({ stageId: 'first-stage' });
		const second = stage({ stageId: 'second-stage', sourceStageIds: ['first-stage'] });

		expect(dependantsOf([first, second], 'first-stage').map((s) => s.stageId)).toEqual([
			'second-stage',
		]);
		expect(patchOfStage(stage({ purpose: 'draft', learned: 'L' }))).toMatchObject({
			name: 'One',
			purpose: 'draft',
			learned: 'L',
		});
	});
});
