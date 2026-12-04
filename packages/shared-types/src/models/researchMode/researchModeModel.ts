import { array, boolean, InferOutput, number, object, optional, string } from 'valibot';

/**
 * Sign Research Mode: the per-document switch, its advanced values, and the
 * scores the server denormalizes onto wordings and arguments.
 * The model itself lives in `@freedi/evidence` (betaEvidence.ts).
 */

/** Scores of a wording: a paragraph's current text, or a proposed option. */
export const ResearchScoreSchema = object({
	alpha: number(),
	beta: number(),
	mean: number(), // C, corroboration
	ciLow: number(), // 80% credible interval
	ciHigh: number(),
	evidenceMass: number(), // how much testing
	pendingCount: number(), // arguments nobody has examined yet
	evaluation: number(), // E, shrunk mean of the evaluations
	combined: number(), // RS
	blockedBy: optional(array(string())), // refuted premises
	modelVersion: string(),
});

export type ResearchScore = InferOutput<typeof ResearchScoreSchema>;

/** Validity of an argument (a Sign `evidence` statement). */
export const ResearchValiditySchema = object({
	alpha: number(),
	beta: number(),
	stands: number(), // P(theta > 0.5)
	force: optional(number()), // critiques only, 0..0.9
	severity: optional(number()), // 0..0.5
	sameAs: optional(array(string())), // judged to make the same point
	separatedFrom: optional(array(string())), // an admin disagreed; never joined again
	groupId: optional(string()), // counted together with every argument that has it
	modelVersion: string(),
});

export type ResearchValidity = InferOutput<typeof ResearchValiditySchema>;

/** An argument nobody examined: the model's prior, and no influence. */
export const BETA_PRIOR_VALIDITY: ResearchValidity = {
	alpha: 2,
	beta: 2,
	stands: 0.5,
	modelVersion: 'beta-evidence-v2',
};

/** What an `evidence` statement of the mode is to its parent; absent: an argument. */
export enum ResearchLink {
	/** No truth value: it moves nothing. An answer becomes a new text. */
	question = 'question',
	/** A claim that must hold for the wording to hold. */
	premise = 'premise',
	/** What follows if the wording is adopted. */
	consequence = 'consequence',
	/** A remark about how the work is done: nobody votes on it. */
	note = 'note',
}

/**
 * - `notNeeded`: on a premise, for one wording: it does not have to hold.
 * - `wanted`: on a consequence: how good or bad it would be, -1 to 1.
 */
export type ResearchFacet = 'notNeeded' | 'wanted';

/** One person's examination of one argument; the document id is `${uid}--${argumentId}`. */
export interface ResearchExamination {
	/** Absent: whether it is valid. With one, the id ends with it. */
	facet?: ResearchFacet;
	/** With `notNeeded`. */
	wordingId?: string;
	examinationId: string;
	/** The argument. */
	statementId: string;
	documentId: string;
	evaluatorId: string;
	/** 1 endorses, -1 rejects, 0 cannot judge (counts for nothing). */
	evaluation: number;
	updatedAt: number;
}

/**
 * The score of a wording nobody tested. Only the server writes a score, so
 * having one is also what admits a proposed wording to Research Mode.
 */
export const UNTESTED_RESEARCH_SCORE: ResearchScore = {
	alpha: 2,
	beta: 2,
	mean: 0.5,
	ciLow: 0.1958001056590917,
	ciHigh: 0.8041998943409083,
	evidenceMass: 0,
	pendingCount: 0,
	evaluation: 0,
	combined: 0,
	modelVersion: 'beta-evidence-v2',
};

export const ResearchModeAdvancedSchema = object({
	refutationWeight: number(),
	waitingPeriodDays: number(),
	closureThreshold: number(),
});

export type ResearchModeAdvanced = InferOutput<typeof ResearchModeAdvancedSchema>;

/** The Research Mode part of a document's `signSettings`. Absent until first used. */
export const ResearchModeSettingsSchema = object({
	researchMode: optional(boolean()),
	/** Researchers are anonymous unless an admin turns this on. */
	researchShowNames: optional(boolean()),
	researchModeAdvanced: optional(ResearchModeAdvancedSchema),
});

export type ResearchModeSettings = InferOutput<typeof ResearchModeSettingsSchema>;

export const DEFAULT_RESEARCH_MODE_ADVANCED: ResearchModeAdvanced = {
	refutationWeight: 4,
	waitingPeriodDays: 7,
	closureThreshold: 0.9,
};

export const RESEARCH_MODE_LIMITS: Record<
	keyof ResearchModeAdvanced,
	{ min: number; max: number; step: number }
> = {
	refutationWeight: { min: 1, max: 20, step: 0.5 },
	waitingPeriodDays: { min: 1, max: 90, step: 1 },
	closureThreshold: { min: 0.5, max: 0.99, step: 0.01 },
};

const ADVANCED_KEYS = Object.keys(DEFAULT_RESEARCH_MODE_ADVANCED) as (keyof ResearchModeAdvanced)[];

function asRecord(value: unknown): Record<string, unknown> {
	return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
}

function isWithinLimits(key: keyof ResearchModeAdvanced, value: unknown): value is number {
	const { min, max } = RESEARCH_MODE_LIMITS[key];
	if (typeof value !== 'number' || (key === 'waitingPeriodDays' && !Number.isInteger(value))) {
		return false;
	}

	return value >= min && value <= max;
}

/** On only for exactly `true`: anything else, or nothing, is off. */
export function isResearchModeOn(signSettings: unknown): boolean {
	return asRecord(signSettings).researchMode === true;
}

/** The advanced values in force: each stored value if valid, otherwise `fallback`. */
export function resolveResearchModeAdvanced(
	stored: unknown,
	fallback: ResearchModeAdvanced = DEFAULT_RESEARCH_MODE_ADVANCED,
): ResearchModeAdvanced {
	const values = asRecord(stored);
	const resolved = { ...fallback };
	for (const key of ADVANCED_KEYS) {
		const value = values[key];
		if (isWithinLimits(key, value)) resolved[key] = value;
	}

	return resolved;
}

/**
 * The Research Mode fields to store or return. Empty when the mode was never
 * touched, so a document that does not use it keeps the same stored fields and
 * the same API response as before the mode existed.
 */
export function mergeResearchModeSettings(
	existing: unknown,
	change: unknown = {},
): ResearchModeSettings {
	const before = asRecord(existing);
	const after = asRecord(change);
	const merged: ResearchModeSettings = {};

	const mode = typeof after.researchMode === 'boolean' ? after.researchMode : before.researchMode;
	if (typeof mode === 'boolean') merged.researchMode = mode;

	const showNames =
		typeof after.researchShowNames === 'boolean'
			? after.researchShowNames
			: before.researchShowNames;
	if (typeof showNames === 'boolean') merged.researchShowNames = showNames;

	if (before.researchModeAdvanced !== undefined || after.researchModeAdvanced !== undefined) {
		merged.researchModeAdvanced = resolveResearchModeAdvanced(
			after.researchModeAdvanced,
			resolveResearchModeAdvanced(before.researchModeAdvanced),
		);
	}

	return merged;
}

/** Scores, or the waiting period, are out of date: turned on, frozen, or other advanced values. */
export function needsResearchRescore(before: unknown, after: unknown): boolean {
	const inForce = (settings: unknown): string => {
		const { researchModeAdvanced, isFrozen } = asRecord(settings);

		return JSON.stringify([resolveResearchModeAdvanced(researchModeAdvanced), isFrozen === true]);
	};

	return (
		isResearchModeOn(after) &&
		(!isResearchModeOn(before) || inForce(before) !== inForce(after))
	);
}
