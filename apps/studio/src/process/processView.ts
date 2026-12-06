import type {
	ActivityRunState,
	StudioKeyNumber,
	StudioKeyNumberView,
	StudioProcess,
	StudioProcessStage,
} from '@freedi/shared-types';

/**
 * Pure view logic of a process: what the path marks as "now" and "next", which
 * quiet sentence a stage needs when its state and its activities disagree, the
 * line on a process card, and the source helpers. No I/O, no clock, no React;
 * the screens (C lanes) call these and render the result.
 */

type Stages = readonly StudioProcessStage[];

// ─── Now and next ──────────────────────────────────────────────────────────

export interface NowAndNext {
	/** Every open stage: several stages may be open at once, all say "now". */
	nowStageIds: string[];
	/** The first planned stage after the last open or closed one, else null. */
	nextStageId: string | null;
}

/**
 * Marks for the path. "Next" is the first planned stage after the last open or
 * closed stage; with none open or closed yet it is the first planned stage.
 * Skipped stages never carry a mark and never move the "last" position.
 */
export function nowAndNext(stages: Stages): NowAndNext {
	const nowStageIds = stages.filter((stage) => stage.state === 'open').map((s) => s.stageId);
	let lastLive = -1;
	stages.forEach((stage, index) => {
		if (stage.state === 'open' || stage.state === 'closed') lastLive = index;
	});
	const next = stages.find((stage, index) => index > lastLive && stage.state === 'planned');

	return { nowStageIds, nextStageId: next?.stageId ?? null };
}

// ─── Mismatch between a stage and its activities ───────────────────────────

/** The three quiet lines of IA §7 / §11. Studio changes nothing by itself. */
export type StageMismatchKind =
	| 'closedWithOpenActivity'
	| 'openWithAllActivitiesClosed'
	| 'plannedWithOpenActivity';

export interface StageMismatch {
	kind: StageMismatchKind;
	/** The activities that make the stage disagree with itself (the open ones, or all of them). */
	activityIds: string[];
}

export interface ActivityRunStateEntry {
	activityId: string;
	/** `null` when the run state is not known (not loaded, not found, or an app with no live state). */
	runState: ActivityRunState | null;
}

/**
 * Returns the mismatch of a stage, or null. At most one applies, because the
 * three differ in the stage's own state. Activities whose run state is unknown
 * count as neither open nor closed.
 */
export function stageMismatch(
	stage: Pick<StudioProcessStage, 'state'>,
	activities: readonly ActivityRunStateEntry[],
): StageMismatch | null {
	const open = activities.filter((a) => a.runState === 'open').map((a) => a.activityId);

	if (stage.state === 'closed' && open.length > 0) {
		return { kind: 'closedWithOpenActivity', activityIds: open };
	}
	if (stage.state === 'planned' && open.length > 0) {
		return { kind: 'plannedWithOpenActivity', activityIds: open };
	}
	if (
		stage.state === 'open' &&
		activities.length > 0 &&
		activities.every((a) => a.runState === 'closed')
	) {
		return {
			kind: 'openWithAllActivitiesClosed',
			activityIds: activities.map((a) => a.activityId),
		};
	}

	return null;
}

// ─── The process card ──────────────────────────────────────────────────────

export type CardSummary =
	/** "Stage n of total" with the name of the first open stage. */
	| { kind: 'stageOf'; n: number; total: number; stageName: string }
	/** No stage is open: only the count ("{{count}} stages"). */
	| { kind: 'count'; count: number };

/** IA §11 rule 4: counts the first open stage; with none open, only the count. */
export function cardSummary(process: Pick<StudioProcess, 'stages'>): CardSummary {
	const index = process.stages.findIndex((stage) => stage.state === 'open');
	if (index < 0) return { kind: 'count', count: process.stages.length };

	return {
		kind: 'stageOf',
		n: index + 1,
		total: process.stages.length,
		stageName: process.stages[index].name,
	};
}

// ─── Sources ───────────────────────────────────────────────────────────────

/** The stages that name `stageId` as a source, in order (the trace read forward). */
export function usedIn(stages: Stages, stageId: string): StudioProcessStage[] {
	return stages.filter((stage) => stage.sourceStageIds.includes(stageId));
}

/**
 * Stages a stage at `position` may name as a source: the earlier ones that are
 * not skipped, newest first. `position` is the zero-based index the stage sits
 * at (or will be inserted at); absent means "at the end".
 */
export function sourceCandidates(stages: Stages, position?: number): StudioProcessStage[] {
	const end = position === undefined ? stages.length : Math.min(position, stages.length);

	return stages
		.slice(0, end)
		.filter((stage) => stage.state !== 'skipped')
		.reverse();
}

/**
 * The source ticked in advance for a new stage (IA §11 rule 2): the stage right
 * before it, or the nearest earlier one that is not skipped. Empty for a first stage.
 */
export function defaultSources(stages: Stages, position?: number): string[] {
	const [previous] = sourceCandidates(stages, position);

	return previous ? [previous.stageId] : [];
}

/**
 * Sources that are not the stage right before this one: the `[↑n]` mark on the
 * path. Returns the 1-based numbers of those stages, in the stage's own order.
 */
export function farSourceNumbers(stages: Stages, stageId: string): number[] {
	const index = stages.findIndex((stage) => stage.stageId === stageId);
	if (index < 0) return [];

	return stages[index].sourceStageIds
		.map((sourceId) => stages.findIndex((stage) => stage.stageId === sourceId))
		.filter((sourceIndex) => sourceIndex >= 0 && sourceIndex !== index - 1)
		.map((sourceIndex) => sourceIndex + 1);
}

/** True when the rail into the stage is solid: it names the stage right before it as a source. */
export function isBasedOnPrevious(stages: Stages, stageId: string): boolean {
	const index = stages.findIndex((stage) => stage.stageId === stageId);
	if (index <= 0) return false;

	return stages[index].sourceStageIds.includes(stages[index - 1].stageId);
}

/** 1-based number of a stage in the process, 0 when it is not there. */
export function stageNumber(stages: Stages, stageId: string): number {
	return stages.findIndex((stage) => stage.stageId === stageId) + 1;
}

/** The stage that holds an activity, if any. */
export function stageOfActivity(
	stages: Stages,
	activityId: string,
): StudioProcessStage | undefined {
	return stages.find((stage) => stage.activities.some((ref) => ref.activityId === activityId));
}

// ─── Key numbers ───────────────────────────────────────────────────────────

/** The stage's typed numbers as view models (`source: 'typed'`), in stored order. */
export function typedKeyNumbers(numbers: readonly StudioKeyNumber[]): StudioKeyNumberView[] {
	return numbers.map((number) => ({
		value: number.value,
		caption: number.caption,
		source: 'typed' as const,
	}));
}

/**
 * Stage totals: live numbers of the same caption and tool are added up across
 * activities (12 sessions give one "Entered" total); typed numbers pass
 * through. Order of first appearance is kept.
 */
export function sumKeyNumbers(views: readonly StudioKeyNumberView[]): StudioKeyNumberView[] {
	const totals = new Map<string, StudioKeyNumberView>();
	const typed: StudioKeyNumberView[] = [];

	for (const view of views) {
		if (view.source === 'typed') {
			typed.push(view);
			continue;
		}
		const key = `${view.tool ?? ''}:${view.caption}`;
		const seen = totals.get(key);
		totals.set(key, seen ? { ...seen, value: seen.value + view.value } : view);
	}

	return [...totals.values(), ...typed];
}
