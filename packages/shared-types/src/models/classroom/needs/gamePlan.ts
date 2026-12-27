import { InferOutput, array, number, object, optional, string } from 'valibot';

/**
 * Needs game: the PLAN a game runs. The nine steps of kind A are data in one plan, not
 * the shape of the engine (architecture 1.1). Everything here is a plain string or a
 * number on the wire: never a valibot picklist, because a new value would fail every
 * strict parse in code that is already deployed (architecture 1.5).
 */

/** What kind of game. Plain strings; `budget` (kind B) is not built yet. */
export const CLASS_GAME_KIND = { needs: 'needs', budget: 'budget' } as const;
export type ClassGameKind = (typeof CLASS_GAME_KIND)[keyof typeof CLASS_GAME_KIND];

/** What the engine knows how to run. A kind is a list of these, in an order. */
export const GAME_STEP_TYPES = [
	'waiting',
	'opening',
	'mixKeyInput',
	'seating',
	'guiding',
	'needsInput',
	'needsPick',
	'groupProposal',
	'compare',
	'results',
] as const;
export type GameStepType = (typeof GAME_STEP_TYPES)[number];

export function isGameStepType(value: unknown): value is GameStepType {
	return typeof value === 'string' && (GAME_STEP_TYPES as readonly string[]).includes(value);
}

/** Part keys of kind A. A part moves by the clock or when server work ends, never by a student. */
export const NEEDS_PART = {
	wait: 'wait',
	countdown: 'countdown',
	watch: 'watch',
	choose: 'choose',
	seat: 'seat',
	/** Each group chooses its question; repeated with `round`, once for each round. */
	ask: 'ask',
	round: 'round',
	write: 'write',
	mixing: 'mixing',
	review: 'review',
	pick: 'pick',
	dealing: 'dealing',
	place: 'place',
	computing: 'computing',
	talk: 'talk',
} as const;

/** Step keys of kind A: the i18n handle (`step.<key>`). */
export const NEEDS_STEP_KEY = {
	waiting: 'waiting',
	opening: 'opening',
	side: 'side',
	tables: 'tables',
	/** Optional: only a plan with question rounds has it. */
	guiding: 'guiding',
	needs: 'needs',
	needsPick: 'needsPick',
	groupProposal: 'groupProposal',
	compare: 'compare',
	results: 'results',
} as const;

/** What ends an untimed part. */
export const PART_UNTIL = { work: 'work', teacher: 'teacher' } as const;

/** The four seams (architecture 1.3). Values are plain strings; one implementation each today. */
export const SEAM_MIX_KEY = { side: 'side', role: 'role' } as const;
export const SEAM_NEEDS_SOURCE = {
	studentsWrite: 'studentsWrite',
	rolesBring: 'rolesBring',
} as const;
export const SEAM_PROPOSAL_FORM = { text: 'text', allocation: 'allocation' } as const;
export const SEAM_PROPOSAL_CHECK = { aiCoverage: 'aiCoverage', arithmetic: 'arithmetic' } as const;

export const GamePlanPartSchema = object({
	key: string(),
	/** 0 = untimed: ends when `until` happens. */
	seconds: number(),
	/** 'work' = the step's server work finished; 'teacher' = one press. Plain string. */
	until: optional(string()),
});
export type GamePlanPart = InferOutput<typeof GamePlanPartSchema>;

export const GamePlanStepSchema = object({
	/** Unique in the plan. */
	key: string(),
	/** One of GAME_STEP_TYPES; a plain string so a newer writer never breaks an older reader. */
	type: string(),
	/** At least one. */
	parts: array(GamePlanPartSchema),
	teacherNote: optional(string()),
});
export type GamePlanStep = InferOutput<typeof GamePlanStepSchema>;

export const GameSeamsSchema = object({
	mixKey: string(),
	needsSource: string(),
	proposalForm: string(),
	proposalCheck: string(),
});
export type GameSeams = InferOutput<typeof GameSeamsSchema>;

/** Who divides the class into groups. Absent = the computer. */
export const GROUPS_BY = { computer: 'computer', students: 'students' } as const;
export type GroupsBy = (typeof GROUPS_BY)[keyof typeof GROUPS_BY];

export const GameRulesSchema = object({
	tableSize: number(),
	/** 'students' = they open groups and join by a code (needs/seating.ts). Plain string (strict-parse trap). */
	groupsBy: optional(string()),
	speakSeconds: number(),
	/** Between two students' turns: time for the next one to prepare. Absent (older games): none. */
	turnGapSeconds: optional(number()),
	needsCount: number(),
	picksCount: number(),
	pickPoints: array(number()),
	dealtCount: number(),
	goalShare: number(),
	/** Kind A only. */
	proposalMaxWords: optional(number()),
	/** How long one student holds the pen before it moves on. 0 or absent: no limit. */
	penSeconds: optional(number()),
	/** Kind B only. */
	budgetTotal: optional(number()),
	budgetUnit: optional(string()),
	population: optional(number()),
});
export type GameRules = InferOutput<typeof GameRulesSchema>;

export const GamePlanSchema = object({
	kind: string(),
	seams: GameSeamsSchema,
	rules: GameRulesSchema,
	steps: array(GamePlanStepSchema),
});
export type GamePlan = InferOutput<typeof GamePlanSchema>;

/** The students open the groups themselves; else the computer divides the class. */
export function opensGroups(plan: Pick<GamePlan, 'rules'>): boolean {
	return plan.rules?.groupsBy === GROUPS_BY.students;
}

/** Default rules of kind A (brief D4, D8, D9, D12, D23, D25). */
export const NEEDS_DEFAULT_RULES: GameRules = {
	tableSize: 3,
	speakSeconds: 60,
	turnGapSeconds: 5,
	needsCount: 10,
	picksCount: 3,
	pickPoints: [2, 1.5, 1],
	dealtCount: 3,
	goalShare: 0.8,
	proposalMaxWords: 45,
	penSeconds: 90,
};

/** The fit range of a lesson, in minutes (planning IA A5). */
export const PLAN_FIT_MIN_MINUTES = 35;
export const PLAN_FIT_MAX_MINUTES = 40;

/**
 * Seconds a plan takes, counting only TIMED parts (seconds > 0). Untimed parts (the
 * wait for the teacher, the mix, the dealing, the results computation) count 0: their
 * length is server work and nobody can promise it. The review part (60 s)
 * is timed and is counted. One function for the teacher's total and the fit line.
 */
export function planTotalSeconds(plan: Pick<GamePlan, 'steps'>): number {
	let total = 0;
	for (const step of plan.steps) {
		for (const part of step.parts) if (part.seconds > 0) total += part.seconds;
	}

	return total;
}

/** True when the total, in minutes, lies in the fit range. */
export function planFits(plan: Pick<GamePlan, 'steps'>): boolean {
	const minutes = planTotalSeconds(plan) / 60;

	return minutes >= PLAN_FIT_MIN_MINUTES && minutes <= PLAN_FIT_MAX_MINUTES;
}

/** The parts of one step, or [] when the index is out of range. */
export function partsOf(plan: Pick<GamePlan, 'steps'>, stepIndex: number): GamePlanPart[] {
	return plan.steps[stepIndex]?.parts ?? [];
}
