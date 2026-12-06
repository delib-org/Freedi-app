import { describe, it, expect } from 'vitest';
import type { StageState, StudioProcessStage } from '@freedi/shared-types';
import {
	cardSummary,
	defaultSources,
	farSourceNumbers,
	isBasedOnPrevious,
	nowAndNext,
	sourceCandidates,
	stageMismatch,
	stageNumber,
	stageOfActivity,
	sumKeyNumbers,
	typedKeyNumbers,
	usedIn,
} from '../processView';

function stage(
	id: string,
	state: StageState,
	extra: Partial<StudioProcessStage> = {},
): StudioProcessStage {
	return {
		stageId: id,
		name: `Stage ${id}`,
		tool: 'sign',
		state,
		sourceStageIds: [],
		keyNumbers: [],
		activities: [],
		outsideLinks: [],
		...extra,
	};
}

describe('nowAndNext', () => {
	it('marks the open stage "now" and the first planned one after it "next"', () => {
		const stages = [
			stage('s1', 'closed'),
			stage('s2', 'open'),
			stage('s3', 'planned'),
			stage('s4', 'planned'),
		];

		expect(nowAndNext(stages)).toEqual({ nowStageIds: ['s2'], nextStageId: 's3' });
	});

	it('says "now" on every open stage', () => {
		const stages = [stage('s1', 'open'), stage('s2', 'open'), stage('s3', 'planned')];

		expect(nowAndNext(stages).nowStageIds).toEqual(['s1', 's2']);
	});

	it('takes the first planned stage as next when nothing has started', () => {
		const stages = [stage('s1', 'planned'), stage('s2', 'planned')];

		expect(nowAndNext(stages)).toEqual({ nowStageIds: [], nextStageId: 's1' });
	});

	it('skips a skipped stage when looking for next', () => {
		const stages = [stage('s1', 'closed'), stage('s2', 'skipped'), stage('s3', 'planned')];

		expect(nowAndNext(stages).nextStageId).toBe('s3');
	});

	it('has no next when nothing is left to do', () => {
		const stages = [stage('s1', 'closed'), stage('s2', 'skipped')];

		expect(nowAndNext(stages)).toEqual({ nowStageIds: [], nextStageId: null });
	});

	it('does not point backwards at a planned stage before the last closed one', () => {
		const stages = [stage('s1', 'planned'), stage('s2', 'closed'), stage('s3', 'planned')];

		expect(nowAndNext(stages).nextStageId).toBe('s3');
	});

	it('handles an empty process', () => {
		expect(nowAndNext([])).toEqual({ nowStageIds: [], nextStageId: null });
	});
});

describe('stageMismatch', () => {
	const open = { activityId: 'a1', runState: 'open' as const };
	const closed = { activityId: 'a2', runState: 'closed' as const };
	const unknown = { activityId: 'a3', runState: null };

	it('finds a closed stage with an activity still open', () => {
		expect(stageMismatch({ state: 'closed' }, [open, closed])).toEqual({
			kind: 'closedWithOpenActivity',
			activityIds: ['a1'],
		});
	});

	it('finds an open stage whose activities are all closed', () => {
		expect(stageMismatch({ state: 'open' }, [closed, { ...closed, activityId: 'a9' }])).toEqual({
			kind: 'openWithAllActivitiesClosed',
			activityIds: ['a2', 'a9'],
		});
	});

	it('finds a planned stage with an activity already open', () => {
		expect(stageMismatch({ state: 'planned' }, [open])).toEqual({
			kind: 'plannedWithOpenActivity',
			activityIds: ['a1'],
		});
	});

	it('is quiet when state and activities agree', () => {
		expect(stageMismatch({ state: 'open' }, [open, closed])).toBeNull();
		expect(stageMismatch({ state: 'closed' }, [closed])).toBeNull();
		expect(stageMismatch({ state: 'planned' }, [])).toBeNull();
	});

	it('does not flag an open stage with no activities (outside the apps)', () => {
		expect(stageMismatch({ state: 'open' }, [])).toBeNull();
	});

	it('does not guess from activities whose run state is unknown', () => {
		expect(stageMismatch({ state: 'closed' }, [unknown])).toBeNull();
		expect(stageMismatch({ state: 'open' }, [closed, unknown])).toBeNull();
	});

	it('says nothing about a skipped stage', () => {
		expect(stageMismatch({ state: 'skipped' }, [open])).toBeNull();
	});
});

describe('cardSummary', () => {
	it('names the first open stage as "stage n of total"', () => {
		const stages = [
			stage('s1', 'closed'),
			stage('s2', 'open', { name: 'Round tables' }),
			stage('s3', 'open'),
			stage('s4', 'planned'),
		];

		expect(cardSummary({ stages })).toEqual({
			kind: 'stageOf',
			n: 2,
			total: 4,
			stageName: 'Round tables',
		});
	});

	it('counts the position among all stages, skipped ones included', () => {
		const stages = [stage('s1', 'skipped'), stage('s2', 'open')];

		expect(cardSummary({ stages })).toMatchObject({ kind: 'stageOf', n: 2, total: 2 });
	});

	it('says only the count when no stage is open', () => {
		expect(cardSummary({ stages: [stage('s1', 'closed'), stage('s2', 'closed')] })).toEqual({
			kind: 'count',
			count: 2,
		});
		expect(cardSummary({ stages: [] })).toEqual({ kind: 'count', count: 0 });
	});
});

describe('sources', () => {
	const stages = [
		stage('s1', 'closed'),
		stage('s2', 'skipped'),
		stage('s3', 'closed', { sourceStageIds: ['s1'] }),
		stage('s4', 'open', { sourceStageIds: ['s3', 's1'] }),
		stage('s5', 'planned'),
	];

	it('lists the stages that use a stage as a source', () => {
		expect(usedIn(stages, 's1').map((s) => s.stageId)).toEqual(['s3', 's4']);
		expect(usedIn(stages, 's5')).toEqual([]);
	});

	it('offers earlier, non-skipped stages newest first', () => {
		expect(sourceCandidates(stages, 3).map((s) => s.stageId)).toEqual(['s3', 's1']);
		expect(sourceCandidates(stages).map((s) => s.stageId)).toEqual(['s5', 's4', 's3', 's1']);
		expect(sourceCandidates(stages, 0)).toEqual([]);
	});

	it('ticks the previous stage by default', () => {
		expect(defaultSources(stages)).toEqual(['s5']);
		expect(defaultSources(stages, 3)).toEqual(['s3']);
	});

	it('passes over a skipped stage when ticking the default', () => {
		expect(defaultSources(stages, 2)).toEqual(['s1']);
	});

	it('ticks nothing for a first stage', () => {
		expect(defaultSources([])).toEqual([]);
		expect(defaultSources(stages, 0)).toEqual([]);
	});

	it('numbers the sources that are not the stage before', () => {
		expect(farSourceNumbers(stages, 's4')).toEqual([1]);
		expect(farSourceNumbers(stages, 's3')).toEqual([1]);
		expect(farSourceNumbers(stages, 's5')).toEqual([]);
		expect(farSourceNumbers(stages, 'missing')).toEqual([]);
	});

	it('tells whether the rail into a stage is solid', () => {
		expect(isBasedOnPrevious(stages, 's4')).toBe(true);
		expect(isBasedOnPrevious(stages, 's3')).toBe(false);
		expect(isBasedOnPrevious(stages, 's1')).toBe(false);
	});

	it('numbers stages from one', () => {
		expect(stageNumber(stages, 's3')).toBe(3);
		expect(stageNumber(stages, 'missing')).toBe(0);
	});
});

describe('stageOfActivity', () => {
	it('finds the stage holding an activity', () => {
		const ref = {
			kind: 'statement' as const,
			activityId: 'act1',
			statementId: 'act1',
			title: 'T',
			addedBy: 'u',
			addedAt: 1,
		};
		const stages = [stage('s1', 'open'), stage('s2', 'open', { activities: [ref] })];

		expect(stageOfActivity(stages, 'act1')?.stageId).toBe('s2');
		expect(stageOfActivity(stages, 'other')).toBeUndefined();
	});
});

describe('key numbers', () => {
	it('adds live numbers of the same caption and tool across activities', () => {
		const totals = sumKeyNumbers([
			{ value: 9, caption: 'Entered', source: 'live', tool: 'join' },
			{ value: 7, caption: 'Entered', source: 'live', tool: 'join' },
			{ value: 3, caption: 'Rated', source: 'live', tool: 'join' },
		]);

		expect(totals).toEqual([
			{ value: 16, caption: 'Entered', source: 'live', tool: 'join' },
			{ value: 3, caption: 'Rated', source: 'live', tool: 'join' },
		]);
	});

	it('keeps numbers of different tools apart and typed ones last', () => {
		const totals = sumKeyNumbers([
			{ value: 5, caption: 'Entered', source: 'typed' },
			{ value: 2, caption: 'Entered', source: 'live', tool: 'join' },
			{ value: 4, caption: 'Entered', source: 'live', tool: 'sign' },
		]);

		expect(totals.map((n) => `${n.source}:${n.tool ?? ''}:${n.value}`)).toEqual([
			'live:join:2',
			'live:sign:4',
			'typed::5',
		]);
	});

	it('turns stored numbers into typed view models', () => {
		expect(typedKeyNumbers([{ id: 'k1', caption: 'For', value: 31 }])).toEqual([
			{ value: 31, caption: 'For', source: 'typed' },
		]);
	});
});
