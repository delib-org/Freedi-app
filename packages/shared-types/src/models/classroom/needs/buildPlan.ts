import { MAX_TABLE_SIZE, STORED_MIN_TABLE_SIZE } from '../classroomModel';
import type { ClassGameSnapshot } from '../classPlanModel';
import {
	CLASS_GAME_KIND,
	GROUPS_BY,
	NEEDS_DEFAULT_RULES,
	NEEDS_PART,
	NEEDS_STEP_KEY,
	PART_UNTIL,
	SEAM_MIX_KEY,
	SEAM_NEEDS_SOURCE,
	SEAM_PROPOSAL_CHECK,
	SEAM_PROPOSAL_FORM,
} from './gamePlan';
import { QUESTIONS_PLACE } from './groupQuestion';
import { questionRoundsOf, questionsPlaceOf } from './guiding';
import type { GamePlan, GamePlanPart, GamePlanStep, GameRules } from './gamePlan';

/**
 * Needs game: kind A's plan, built by one pure function from the activity's snapshot
 * (architecture 1.1). Lengths come from `snapshot.steps` when present and from the
 * defaults below when absent; the plan is then written once into the game doc.
 */

/** Seconds of the default plan. Step rows of the planning editor (planning IA 7.1). */
export const NEEDS_DEFAULT_SECONDS = {
	waiting: 120,
	opening: 240,
	side: 90,
	tables: 90,
	/** Time to choose a question, in each round. */
	guiding: 60,
	needsWrite: 90,
	needsPick: 150,
	groupWrite: 330,
	/** Only in games started before the rating. */
	compare: 300,
	rate: 150,
	improve: 120,
	rateAgain: 150,
	results: 270,
} as const;
/**
 * What plans saved before the rating hold for the two steps that pay for it (IA needs-consensus
 * 6.8). The editor saved every row, so such a value is the old default, not a teacher's choice:
 * it is read as today's default, and the lesson keeps its length.
 */
export const LEGACY_DEFAULT_SECONDS = { groupWrite: 480, results: 300 } as const;
/** The review part of step 6: the teacher reads the needs and checks the joins (brief D31); her press opens the pick sooner. */
export const REVIEW_SECONDS = 60;
/** "Need or solution?", before the needs round; the teacher may end it sooner. */
export const EXPLAIN_SECONDS = 30;
/** Bounds of a typed length. Anything else falls back to the default. */
export const MIN_PART_SECONDS = 10;
export const MAX_PART_SECONDS = 3600;
export const MIN_SPEAK_SECONDS = 10;
export const MAX_SPEAK_SECONDS = 300;
export const MIN_PROPOSAL_WORDS = 5;
export const MAX_PROPOSAL_WORDS = 200;
export const MIN_GOAL_SHARE = 0.1;
export const MIN_PEN_SECONDS = 15;
export const MAX_PEN_SECONDS = 900;

type SnapshotStep = NonNullable<ClassGameSnapshot['steps']>[number];

function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
	return typeof value === 'number' && Number.isFinite(value)
		? Math.min(max, Math.max(min, value))
		: fallback;
}

/** A typed length in whole seconds; a bad value falls back, never throws. */
function secondsOr(value: unknown, fallback: number): number {
	return typeof value === 'number' && Number.isFinite(value) && value >= MIN_PART_SECONDS
		? Math.min(MAX_PART_SECONDS, Math.round(value))
		: fallback;
}

/** Seconds with the pen; 0 is the teacher's "no limit". */
function penSecondsOf(value: number | undefined): number {
	if (value === 0) return 0;

	return Math.round(
		clampNumber(value, MIN_PEN_SECONDS, MAX_PEN_SECONDS, NEEDS_DEFAULT_RULES.penSeconds ?? 0),
	);
}

/** Rules of kind A: the settings the teacher may change, clamped; the rest are fixed. */
export function needsRulesOf(settings: ClassGameSnapshot['settings']): GameRules {
	return {
		...NEEDS_DEFAULT_RULES,
		tableSize: Math.round(
			clampNumber(
				settings.tableSize,
				STORED_MIN_TABLE_SIZE,
				MAX_TABLE_SIZE,
				NEEDS_DEFAULT_RULES.tableSize,
			),
		),
		speakSeconds: Math.round(
			clampNumber(
				settings.speakSeconds,
				MIN_SPEAK_SECONDS,
				MAX_SPEAK_SECONDS,
				NEEDS_DEFAULT_RULES.speakSeconds,
			),
		),
		proposalMaxWords: Math.round(
			clampNumber(
				settings.proposalMaxWords,
				MIN_PROPOSAL_WORDS,
				MAX_PROPOSAL_WORDS,
				NEEDS_DEFAULT_RULES.proposalMaxWords ?? MIN_PROPOSAL_WORDS,
			),
		),
		penSeconds: penSecondsOf(settings.penSeconds),
		...(settings.groupsBy === GROUPS_BY.students ? { groupsBy: GROUPS_BY.students } : {}),
		goalShare: clampNumber(settings.goalShare, MIN_GOAL_SHARE, 1, NEEDS_DEFAULT_RULES.goalShare),
	};
}

type RoundRules = Pick<GameRules, 'tableSize' | 'speakSeconds' | 'turnGapSeconds'>;

/**
 * Length of a speaking round: each student's time, and the time to prepare between two turns. The
 * same for every group: one with a student more shares it (see `slotMsOf`), so all end together.
 */
export function roundSeconds({ tableSize, speakSeconds, turnGapSeconds = 0 }: RoundRules): number {
	return tableSize * speakSeconds + Math.max(0, tableSize - 1) * turnGapSeconds;
}

function stepOverrides(snapshot: ClassGameSnapshot): Map<string, SnapshotStep> {
	const byKey = new Map<string, SnapshotStep>();
	for (const step of snapshot.steps ?? []) if (!byKey.has(step.key)) byKey.set(step.key, step);

	return byKey;
}

/** A step before it has its note: key, type, parts. */
type StepDef = [string, string, GamePlanPart[]];

const timed = (key: string, seconds: number, until?: string): GamePlanPart => ({
	key,
	seconds,
	...(until ? { until } : {}),
});
const untimed = (key: string, until: string): GamePlanPart => timed(key, 0, until);

/**
 * Step 8: the proposals are collected, the teacher reads them, they are handed out, the class
 * rates, the groups improve. Then the same stop again, so no text changes while the class rates
 * again: collected, read by the teacher, rated.
 */
function ratingParts(row: SnapshotStep | undefined): GamePlanPart[] {
	const check = [
		untimed(NEEDS_PART.gather, PART_UNTIL.work),
		untimed(NEEDS_PART.teacherRead, PART_UNTIL.teacher),
	];

	return [
		...check,
		untimed(NEEDS_PART.dealing, PART_UNTIL.work),
		timed(NEEDS_PART.rate, secondsOr(row?.rateSeconds, NEEDS_DEFAULT_SECONDS.rate)),
		timed(NEEDS_PART.improve, secondsOr(row?.improveSeconds, NEEDS_DEFAULT_SECONDS.improve)),
		...check,
		timed(NEEDS_PART.rateAgain, secondsOr(row?.rateAgainSeconds, NEEDS_DEFAULT_SECONDS.rateAgain)),
	];
}

/** The investigation questions, where the teacher put them. No rounds: the steps as they are. */
function withQuestions(
	defs: StepDef[],
	settings: ClassGameSnapshot['settings'],
	ask: GamePlanPart,
	round: GamePlanPart,
): StepDef[] {
	const rounds = questionRoundsOf(settings);
	if (rounds === 0) return defs;
	const next =
		questionsPlaceOf(settings) === QUESTIONS_PLACE.beforeProposal
			? NEEDS_STEP_KEY.groupProposal
			: NEEDS_STEP_KEY.needs;
	const at = defs.findIndex(([key]) => key === next);
	const parts = Array.from({ length: rounds }, () => [ask, round]).flat();

	return [...defs.slice(0, at), [NEEDS_STEP_KEY.guiding, 'guiding', parts], ...defs.slice(at)];
}

/**
 * Kind A's nine steps (architecture 1.1; step 8 is the rating, IA needs-consensus), and the investigation questions when the teacher asked for them. `snapshot.steps[i].seconds` is the length of the
 * step's main timed part; in the round steps the round follows from the rules (`roundSeconds`)
 * and `writeSeconds` is the writing time, so `seconds` of those rows is not read.
 */
export function buildNeedsPlan(snapshot: ClassGameSnapshot): GamePlan {
	const rules = needsRulesOf(snapshot.settings);
	const over = stepOverrides(snapshot);
	// Saved before the rating: a row for the comparison and none for the rating.
	const isLegacy = over.has(NEEDS_STEP_KEY.compare) && !over.has(NEEDS_STEP_KEY.rate);
	const current = (value: number | undefined, legacy?: number): number | undefined =>
		isLegacy && value === legacy ? undefined : value;
	const main = (key: string, fallback: number, legacy?: number): number =>
		secondsOr(current(over.get(key)?.seconds, legacy), fallback);
	const write = (key: string, fallback: number, legacy?: number): number =>
		secondsOr(current(over.get(key)?.writeSeconds, legacy), fallback);
	const round = timed(NEEDS_PART.round, roundSeconds(rules));
	const defs: StepDef[] = [
		[
			NEEDS_STEP_KEY.waiting,
			'waiting',
			[
				untimed(NEEDS_PART.wait, PART_UNTIL.teacher),
				timed(NEEDS_PART.countdown, main('waiting', NEEDS_DEFAULT_SECONDS.waiting)),
			],
		],
		[
			NEEDS_STEP_KEY.opening,
			'opening',
			[timed(NEEDS_PART.watch, main('opening', NEEDS_DEFAULT_SECONDS.opening))],
		],
		[
			NEEDS_STEP_KEY.side,
			'mixKeyInput',
			[timed(NEEDS_PART.choose, main('side', NEEDS_DEFAULT_SECONDS.side))],
		],
		[
			NEEDS_STEP_KEY.tables,
			'seating',
			[timed(NEEDS_PART.seat, main('tables', NEEDS_DEFAULT_SECONDS.tables))],
		],
		[
			NEEDS_STEP_KEY.needs,
			'needsInput',
			[
				timed(NEEDS_PART.explain, EXPLAIN_SECONDS),
				round,
				timed(NEEDS_PART.write, write('needs', NEEDS_DEFAULT_SECONDS.needsWrite)),
			],
		],
		[
			NEEDS_STEP_KEY.needsPick,
			'needsPick',
			[
				untimed(NEEDS_PART.mixing, PART_UNTIL.work),
				timed(NEEDS_PART.review, REVIEW_SECONDS, PART_UNTIL.teacher),
				timed(NEEDS_PART.pick, main('needsPick', NEEDS_DEFAULT_SECONDS.needsPick)),
			],
		],
		[
			NEEDS_STEP_KEY.groupProposal,
			'groupProposal',
			[
				round,
				timed(
					NEEDS_PART.write,
					write(
						'groupProposal',
						NEEDS_DEFAULT_SECONDS.groupWrite,
						LEGACY_DEFAULT_SECONDS.groupWrite,
					),
				),
			],
		],
		[NEEDS_STEP_KEY.rate, 'rate', ratingParts(over.get(NEEDS_STEP_KEY.rate))],
		[
			NEEDS_STEP_KEY.results,
			'results',
			[
				untimed(NEEDS_PART.computing, PART_UNTIL.work),
				timed(
					NEEDS_PART.talk,
					main('results', NEEDS_DEFAULT_SECONDS.results, LEGACY_DEFAULT_SECONDS.results),
				),
			],
		],
	];
	const ask = timed(NEEDS_PART.ask, main('guiding', NEEDS_DEFAULT_SECONDS.guiding));
	const steps: GamePlanStep[] = withQuestions(defs, snapshot.settings, ask, round).map(
		([key, type, parts]) => {
			const note = over.get(key)?.teacherNote?.trim();

			return { key, type, parts, ...(note ? { teacherNote: note } : {}) };
		},
	);

	return {
		kind: CLASS_GAME_KIND.needs,
		seams: {
			mixKey: SEAM_MIX_KEY.side,
			needsSource: SEAM_NEEDS_SOURCE.studentsWrite,
			proposalForm: SEAM_PROPOSAL_FORM.text,
			proposalCheck: SEAM_PROPOSAL_CHECK.aiCoverage,
		},
		// Every game built from now on; a running game keeps the plan it started with.
		rules: { ...rules, ownPace: true, teacherCheck: true },
		steps,
	};
}

/** The plan of a snapshot's kind. Null for today's game and for a kind that is not built (budget). */
export function buildPlan(snapshot: ClassGameSnapshot): GamePlan | null {
	return snapshot.settings.classGameKind === CLASS_GAME_KIND.needs
		? buildNeedsPlan(snapshot)
		: null;
}

/** The step rows the planning editor starts with (the defaults of the plan, as snapshot steps). */
export function defaultNeedsSteps(rules: RoundRules = NEEDS_DEFAULT_RULES): SnapshotStep[] {
	const roundTotal = roundSeconds(rules);

	return [
		{ key: NEEDS_STEP_KEY.waiting, seconds: NEEDS_DEFAULT_SECONDS.waiting },
		{ key: NEEDS_STEP_KEY.opening, seconds: NEEDS_DEFAULT_SECONDS.opening },
		{ key: NEEDS_STEP_KEY.side, seconds: NEEDS_DEFAULT_SECONDS.side },
		{ key: NEEDS_STEP_KEY.tables, seconds: NEEDS_DEFAULT_SECONDS.tables },
		{
			key: NEEDS_STEP_KEY.needs,
			seconds: EXPLAIN_SECONDS + roundTotal + NEEDS_DEFAULT_SECONDS.needsWrite,
			writeSeconds: NEEDS_DEFAULT_SECONDS.needsWrite,
		},
		{ key: NEEDS_STEP_KEY.needsPick, seconds: NEEDS_DEFAULT_SECONDS.needsPick },
		{
			key: NEEDS_STEP_KEY.groupProposal,
			seconds: roundTotal + NEEDS_DEFAULT_SECONDS.groupWrite,
			writeSeconds: NEEDS_DEFAULT_SECONDS.groupWrite,
		},
		{
			key: NEEDS_STEP_KEY.rate,
			seconds:
				NEEDS_DEFAULT_SECONDS.rate +
				NEEDS_DEFAULT_SECONDS.improve +
				NEEDS_DEFAULT_SECONDS.rateAgain,
			rateSeconds: NEEDS_DEFAULT_SECONDS.rate,
			improveSeconds: NEEDS_DEFAULT_SECONDS.improve,
			rateAgainSeconds: NEEDS_DEFAULT_SECONDS.rateAgain,
		},
		{ key: NEEDS_STEP_KEY.results, seconds: NEEDS_DEFAULT_SECONDS.results },
	];
}
