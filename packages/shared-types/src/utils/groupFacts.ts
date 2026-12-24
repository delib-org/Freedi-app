/**
 * What an AI summary is allowed to say about HOW MANY people stand behind a
 * result.
 *
 * The consensus score is discounted for small samples when no population size
 * is declared, so five people who all rate an answer at the maximum still
 * score about 0.33. Handed that number alone, the model reported "medium
 * agreement" for a unanimous group. The summary therefore gets the facts a
 * person would use (who rated, out of how many, and the average rating) plus
 * rules for wording them, and is told never to quote the score.
 *
 * One source for every app whose AI describes what a group answered, rated or
 * agreed: the main app and Join summaries, agreement drafts, the Sign document
 * report, the Agora question record and the Mass Consensus feedback. It lives
 * in shared-types because Mass Consensus builds its prompt outside functions.
 *
 * Pure: no I/O. The size of the whole group is resolved by the caller: the
 * declared N with the same walk the consensus code uses
 * (resolveStakeholderCount), or what the app itself knows (an Agora session's
 * students).
 */

/** Thresholds for how a summary may speak about the group. */
export const GROUP_SIZE = {
	/** Fewer raters than this is called a small group, whatever the ratings. */
	SMALL_GROUP_MAX_RATERS: 10,
	/** At or above this share of the declared N, the raters may be called "the group". */
	MOST_OF_GROUP_MIN_SHARE: 0.66,
	/** Below this share of the declared N, the raters are only a sample of it. */
	SAMPLE_MAX_SHARE: 0.2,
} as const;

/**
 * Average-rating bands, on the stored -1..1 scale. Open groups rate generously:
 * among 30 raters an average of 0.72 gives a consensus score of only about 0.49
 * and shows in the app as partial agreement, so "high" starts above that.
 * "Very high" is kept for near-unanimous maximum ratings.
 */
export const RATING_LEVEL = {
	VERY_HIGH_MIN: 0.9,
	HIGH_MIN: 0.75,
	MODERATE_MIN: 0.4,
	LOW_MIN: 0.1,
	MIXED_MIN: -0.1,
} as const;

/** Ratings are stored as -1..1 and shown to people as -100..+100. */
const RATING_DISPLAY_SCALE = 100;

/**
 * How the raters relate to the declared population:
 * - `undefined`: nobody declared a group size
 * - `most`: most of the declared group rated
 * - `part`: a real part rated, the rest have not weighed in yet
 * - `sample`: the raters are a small sample of a much larger population
 */
export type GroupCoverage = 'undefined' | 'most' | 'part' | 'sample';

export interface GroupFactsInput {
	/** Distinct people who rated at least one answer of the question. */
	raters: number;
	/** N a human declared on the question or an ancestor; absent when none. */
	declaredPopulation?: number;
	/** People who opened the question, when the statement carries that counter. */
	entered?: number;
}

export interface GroupFacts {
	raters: number;
	declaredPopulation?: number;
	entered?: number;
	coverage: GroupCoverage;
	isSmallGroup: boolean;
}

export interface AnswerRating {
	consensus: number;
	averageEvaluation: number;
	numberOfEvaluators: number;
}

function positiveCount(value: number | undefined): number | undefined {
	return typeof value === 'number' && Number.isFinite(value) && value > 0
		? Math.round(value)
		: undefined;
}

function coverageOf(raters: number, declaredPopulation: number | undefined): GroupCoverage {
	if (declaredPopulation === undefined) return 'undefined';
	const share = raters / declaredPopulation;
	if (share >= GROUP_SIZE.MOST_OF_GROUP_MIN_SHARE) return 'most';
	if (share < GROUP_SIZE.SAMPLE_MAX_SHARE) return 'sample';

	return 'part';
}

export function buildGroupFacts(input: GroupFactsInput): GroupFacts {
	const raters = positiveCount(input.raters) ?? 0;
	const declaredPopulation = positiveCount(input.declaredPopulation);
	const entered = positiveCount(input.entered);

	return {
		raters,
		...(declaredPopulation !== undefined ? { declaredPopulation } : {}),
		// A counter below the rater count is stale; do not hand the model a contradiction.
		...(entered !== undefined && entered >= raters ? { entered } : {}),
		coverage: coverageOf(raters, declaredPopulation),
		isSmallGroup: raters < GROUP_SIZE.SMALL_GROUP_MAX_RATERS,
	};
}

/**
 * The question-level rater count, falling back to the best-rated answer when
 * the parent counter was never written (older questions).
 */
export function countRaters(
	questionRaters: number | undefined,
	answers: Pick<AnswerRating, 'numberOfEvaluators'>[],
): number {
	const fromQuestion = positiveCount(questionRaters);
	if (fromQuestion !== undefined) return fromQuestion;

	return answers.reduce((most, answer) => Math.max(most, answer.numberOfEvaluators || 0), 0);
}

function ratingLevel(averageEvaluation: number): string {
	if (averageEvaluation >= RATING_LEVEL.VERY_HIGH_MIN) return 'very high';
	if (averageEvaluation >= RATING_LEVEL.HIGH_MIN) return 'high';
	if (averageEvaluation >= RATING_LEVEL.MODERATE_MIN) return 'moderate';
	if (averageEvaluation >= RATING_LEVEL.LOW_MIN) return 'low';
	if (averageEvaluation >= RATING_LEVEL.MIXED_MIN) return 'mixed';

	return 'negative';
}

function signedRating(averageEvaluation: number): string {
	const shown = Math.round(averageEvaluation * RATING_DISPLAY_SCALE);

	return shown > 0 ? `+${shown}` : `${shown}`;
}

/**
 * One answer's numbers as the prompt shows them. The consensus score stays in
 * (it is what ordered the answers) but is labelled as internal.
 */
export function describeAnswerRating(answer: AnswerRating): string {
	const raters = answer.numberOfEvaluators;
	const people = raters === 1 ? '1 person' : `${raters} people`;

	return `rated by ${people}, average rating ${signedRating(answer.averageEvaluation)} on a -100 to +100 scale (${ratingLevel(answer.averageEvaluation)}); internal ranking score ${answer.consensus.toFixed(2)}, not for readers`;
}

/**
 * The words one app uses for the people it counts. The facts and thresholds
 * are the same everywhere; only the act being counted differs (rating answers
 * of a question, responding to a document) and how the size of the whole group
 * is known.
 */
export interface GroupWording {
	/** What the counted people did, after "People who". */
	acted: string;
	/** The same act as a bare past-tense verb. */
	verb: string;
	/** The counted people as a plural noun. */
	actors: string;
	/** What everyone who came did, after "People who". */
	opened: string;
	/** What the size of the whole group is called. */
	population: string;
	/** What is said when nobody gave that size. */
	populationUnknown: string;
	/** How the "everyone took part" example ends, after "all N participants". */
	unanimousExample: string;
}

/** A question whose answers people rate: the main app, Join, Mass Consensus. */
export const QUESTION_GROUP_WORDING: GroupWording = {
	acted: 'rated at least one answer',
	verb: 'rated',
	actors: 'raters',
	opened: 'opened the question',
	population: 'Declared group size',
	populationUnknown: 'Nobody stated how many people this decision is about.',
	unanimousExample: 'rated this highly',
};

function populationLine(facts: GroupFacts, wording: GroupWording): string {
	const { raters, declaredPopulation } = facts;
	if (declaredPopulation === undefined) {
		return `- ${wording.population}: NOT DEFINED. ${wording.populationUnknown}`;
	}
	const notYet = Math.max(declaredPopulation - raters, 0);

	return `- ${wording.population}: ${declaredPopulation} people. ${raters} of ${declaredPopulation} ${wording.verb}; ${notYet} have not ${wording.verb} yet.`;
}

function coverageRule(facts: GroupFacts, wording: GroupWording): string {
	const { raters, declaredPopulation } = facts;
	const { verb } = wording;
	switch (facts.coverage) {
		case 'most':
			return `- Most of the group ${verb}, so you may speak about "the group" plainly, with the numbers (for example: "all ${raters} participants ${wording.unanimousExample}" when everyone ${verb}, otherwise "${raters} of ${declaredPopulation}").`;
		case 'part':
			return `- Only part of the group ${verb}. Say that ${raters} of ${declaredPopulation} ${verb} and that the rest have not weighed in yet. Do not present the result as the whole group's position.`;
		case 'sample':
			return `- The ${raters} ${wording.actors} are a small sample of a population of ${declaredPopulation}. Present the result as an indication from a sample, NOT as the position of the population. Say how many of how many ${verb}.`;
		default:
			return `- The group size is not defined. Say that ${raters} people ${verb} and that, because the size of the group is not defined, it is unknown how representative this is. Do not generalise to a wider public, community or population.`;
	}
}

/** The facts about who took part, one per line, for any prompt that needs them. */
export function groupFactLines(
	facts: GroupFacts,
	wording: GroupWording = QUESTION_GROUP_WORDING,
): string[] {
	const lines = [`- People who ${wording.acted}: ${facts.raters}.`, populationLine(facts, wording)];
	if (facts.entered !== undefined) {
		lines.push(
			`- People who ${wording.opened}: ${facts.entered} (not all of them ${wording.verb}).`,
		);
	}
	if (facts.isSmallGroup) {
		lines.push(
			`- This is a SMALL group (fewer than ${GROUP_SIZE.SMALL_GROUP_MAX_RATERS} ${wording.actors}).`,
		);
	}

	return lines;
}

/** The "who is behind these numbers" block of a summary prompt. */
export function renderGroupFacts(
	facts: GroupFacts,
	wording: GroupWording = QUESTION_GROUP_WORDING,
): string {
	return `## Who Took Part
${groupFactLines(facts, wording).join('\n')}`;
}

/** The score is a ranking tool. Readers get words, raters and average ratings. */
export const SCORE_STAYS_INTERNAL_RULE =
	'- NEVER show the internal ranking score (or any "consensus score" number) to readers. It is discounted for small samples and misleads when quoted. Describe agreement in words, based on the average rating and on how many people rated.';

/** Group size limits how far a result reaches, never how strongly people agree. */
export const STRENGTH_FROM_RATINGS_RULE =
	'- Judge the strength of agreement from the average rating. The level in parentheses after each average (very high, high, moderate, low, mixed, negative) is already calibrated: describe each answer with that level, never a stronger one. A moderate level is support with reservations, not high agreement. When everyone who rated gave a high or very high rating, that is strong (or unanimous) agreement AMONG THOSE WHO RATED. Never call it "medium", "moderate" or "partial" because the group is small. Group size limits how far the result reaches, not how strongly the raters agree.';

/**
 * The two rules every AI text built on ratings must keep, whatever its genre:
 * the score stays internal, and group size never downgrades how strongly the
 * raters agree.
 */
export const SCORE_AND_STRENGTH_RULES: readonly string[] = [
	SCORE_STAYS_INTERNAL_RULE,
	STRENGTH_FROM_RATINGS_RULE,
];

/** Expressions a text about a small group must not use. */
export const SMALL_GROUP_FORBIDDEN_WORDING =
	'"broad consensus", "wide agreement", "the public" or "the community" (or their equivalents in the output language)';

/**
 * How far a result reaches: who may be spoken for, and what a small group may
 * not be called. For any AI text that speaks about "the group", whether or not
 * it also describes ratings.
 */
export function groupReachRules(
	facts: GroupFacts,
	wording: GroupWording = QUESTION_GROUP_WORDING,
): string[] {
	const rules = [coverageRule(facts, wording)];
	if (facts.isSmallGroup) {
		rules.push(
			`- State plainly that this is a small group. Do not use expressions such as ${SMALL_GROUP_FORBIDDEN_WORDING}.`,
		);
	}

	return rules;
}

/** Closes every rule block: the rules are about meaning, not English phrases. */
export const OUTPUT_LANGUAGE_RULE =
	'- These rules apply in the output language: express their meaning naturally in it, do not translate the English examples word for word.';

/**
 * Wording rules for agreement and group size. Written in English as
 * instructions about meaning, not as phrases to copy, so they hold in whatever
 * language the summary is written in.
 */
export function renderAgreementRules(
	facts: GroupFacts,
	wording: GroupWording = QUESTION_GROUP_WORDING,
): string {
	const rules = [
		...SCORE_AND_STRENGTH_RULES,
		`- Whenever you describe how strong the agreement is, state how many people ${wording.verb}.`,
		...groupReachRules(facts, wording),
		OUTPUT_LANGUAGE_RULE,
	];

	return `**HOW TO TALK ABOUT AGREEMENT AND GROUP SIZE - FOLLOW STRICTLY**:
${rules.join('\n')}`;
}
