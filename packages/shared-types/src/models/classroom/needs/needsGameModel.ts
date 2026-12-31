import { InferOutput, array, boolean, number, object, optional, record, string } from 'valibot';
import { GameClockSchema } from './clock';
import { ClassNeedSchema } from './classNeed';
import { GamePlanSchema } from './gamePlan';
import { GameGuidingSchema } from './groupQuestion';
import { ProposalBodySchema } from './proposalBody';

/**
 * Needs game: the server-written game doc `classNeedsGames/{mainId}` (architecture 2.1)
 * and the names of the seven collections the game adds. It holds the step, the clock
 * and the class numbers a phone needs to paint any screen. It never holds a uid, a
 * name or a side (brief D20): `groups` carry table ids and a name INDEX only.
 */

export const CLASS_NEEDS_GAMES_COLLECTION = 'classNeedsGames';
export const CLASS_RAW_NEEDS_COLLECTION = 'classRawNeeds';
export const CLASS_NEED_CHOICES_COLLECTION = 'classNeedChoices';
export const CLASS_GROUP_PROPOSALS_COLLECTION = 'classGroupProposals';
export const CLASS_COMPARISONS_COLLECTION = 'classComparisons';
export const CLASS_PROPOSAL_CHECKS_COLLECTION = 'classProposalChecks';
export const CLASS_OWN_QUESTIONS_COLLECTION = 'classOwnQuestions';
export const CLASS_PROPOSAL_RATINGS_COLLECTION = 'classProposalRatings';
/** A phone that left the game (needsDocs.ts, ClassAwayMark). Admins only read it. */
export const CLASS_AWAY_MARKS_COLLECTION = 'classAwayMarks';
/** Server-only companion of a game doc: `classNeedsGames/{mainId}/server/finals`. No client read at all. */
export const CLASS_NEEDS_SERVER_SUBCOLLECTION = 'server';
export const CLASS_NEEDS_FINALS_DOC = 'finals';
/** Games that rate: which text is behind each key, and how often each was rated. Server only. */
export const CLASS_NEEDS_RATING_POOL_DOC = 'ratingPool';
export const CLASS_NEEDS_RATING_COUNTS_DOC = 'ratingCounts';

/** After the writing ends, needs that phones send by themselves are still taken for this long. */
export const LATE_NEEDS_MS = 5_000;

/** Every collection the needs game adds (nine): permanent delete must learn them all (lessonFootprint). */
export const NEEDS_GAME_COLLECTIONS = [
	CLASS_NEEDS_GAMES_COLLECTION,
	CLASS_RAW_NEEDS_COLLECTION,
	CLASS_NEED_CHOICES_COLLECTION,
	CLASS_GROUP_PROPOSALS_COLLECTION,
	CLASS_COMPARISONS_COLLECTION,
	CLASS_PROPOSAL_CHECKS_COLLECTION,
	CLASS_OWN_QUESTIONS_COLLECTION,
	CLASS_PROPOSAL_RATINGS_COLLECTION,
	CLASS_AWAY_MARKS_COLLECTION,
] as const;

/** `${mainId}--${uid}`: raw need, choice, comparison, ratings and away mark of one student. */
export function needsStudentDocId(mainId: string, uid: string): string {
	return `${mainId}--${uid}`;
}

/** `${mainId}--${hash}`: the check cache; the hash covers body, version, model and prompt. */
export function classProposalCheckId(mainId: string, hash: string): string {
	return `${mainId}--${hash}`;
}

/** Where the class's class-needs stand. Plain strings on the wire. */
export const NEEDS_STATE = {
	none: 'none',
	proposed: 'proposed',
	open: 'open',
	frozen: 'frozen',
} as const;
export const WORK_STATUS = { running: 'running', done: 'done', failed: 'failed' } as const;
export const MIX_STATUS = {
	running: 'running',
	done: 'done',
	failed: 'failed',
	manual: 'manual',
} as const;
/** Mirror of lessonPlan.status. */
export const NEEDS_GAME_STATUS = { live: 'live', paused: 'paused', ended: 'ended' } as const;
/** How the results were reached. */
export const RESULTS_BASIS = {
	/** Games that compare: the students' placements, or nothing when nobody placed. */
	comparison: 'comparison',
	none: 'none',
	/** Games that rate: the consensus score of the faces. `results.consensus` holds it. */
	consensus: 'consensus',
} as const;

/** How many group names the locale files hold, in one order in every language. */
export const GROUP_NAME_COUNT = 24;

export const GameGroupSchema = object({
	tableId: string(),
	n: number(),
	/** Index into the group-name list of the locale files: each device reads it in its own language. */
	nameIndex: number(),
	size: number(),
});
export type GameGroup = InferOutput<typeof GameGroupSchema>;

export const GameWorkSchema = object({
	key: string(),
	status: string(),
	startedAt: number(),
	attempt: number(),
	/** Steps the class left forward and the server still has to close (take drafts, freeze). */
	closesSteps: optional(array(number())),
});
export type GameWork = InferOutput<typeof GameWorkSchema>;

export const GameMixSchema = object({
	status: string(),
	rawCount: number(),
	attempt: number(),
	model: optional(string()),
	ms: optional(number()),
});
export type GameMix = InferOutput<typeof GameMixSchema>;

/** Step 7 and later: when each group sent, never what. */
export const GameSentSchema = object({ sentAt: number(), version: number() });

export const NeedsResultOrderSchema = object({
	tableId: string(),
	place: number(),
	score: number(),
	cover: number(),
});

/** One proposal as the rating left it. */
export const NeedsConsensusProposalSchema = object({
	tableId: string(),
	/** False: not enough ratings, so no score. */
	ranked: boolean(),
	/** The consensus score, -1..1. */
	score: optional(number()),
	/** Students who rated it, of the N who could. Shown next to every score. */
	n: number(),
	N: number(),
	/** How many gave each face, from -1 to 1. */
	faces: array(number()),
	/** The text that was rated, so no screen shows one sent since. Absent in older games. */
	body: optional(ProposalBodySchema),
});

/** Results of a game that rates (basis 'consensus'). No places: winner, leading proposals, or no agreement. */
export const NeedsConsensusSchema = object({
	/** 'winner' | 'leading' | 'none' | 'unranked'. */
	outcome: string(),
	/** Two or more when the first is not clearly ahead; else empty. */
	leadingIds: array(string()),
	/** Ranked by score, highest first; then those without enough ratings. */
	proposals: array(NeedsConsensusProposalSchema),
	/** Ratings a proposal needed to be ranked. */
	minRatings: number(),
	/** Students in the game when the results were counted. */
	students: number(),
});
export type NeedsConsensus = InferOutput<typeof NeedsConsensusSchema>;

/** `podium.from` before any place is open: under the third. */
export const PODIUM_CLOSED = 4;

export const NeedsResultsSchema = object({
	basis: string(),
	order: array(NeedsResultOrderSchema),
	/** Table ids; more than one on a shared win; empty when basis is 'none'. */
	winnerIds: array(string()),
	/** What the winners wrote: a phone reads only its own group's proposal. Absent in older games. */
	winners: optional(
		array(
			object({
				tableId: string(),
				body: ProposalBodySchema,
				/**
				 * The ids of the needs a winner's text answers, by its check. Only winners have it.
				 * Absent when the text was not checked, and in older games.
				 */
				answered: optional(array(string())),
			}),
		),
	),
	/** needId -> table ids. */
	champions: record(string(), array(string())),
	goal: object({ share: number(), best: number(), reached: boolean() }),
	talkNeedId: optional(string()),
	/**
	 * Present when basis is 'consensus'. Then `order` holds the ranked proposals (place = position,
	 * cover 0), `winnerIds` the one clear winner or nothing, `winners` the texts of the winning or
	 * leading proposals, `champions` nothing, and `goal` reads the score: share = the goal score.
	 */
	consensus: optional(NeedsConsensusSchema),
	computedAt: number(),
	needsVersion: number(),
});
export type NeedsResults = InferOutput<typeof NeedsResultsSchema>;

export const ClassNeedsGameSchema = object({
	mainId: string(),
	kind: string(),
	plan: GamePlanSchema,
	/** Copy of "השאלה לפתרון", so a phone needs no sub-question query. */
	question: string(),
	/** Present when the plan has the investigation-questions step. */
	guiding: optional(GameGuidingSchema),
	stepIndex: number(),
	partIndex: number(),
	/** +1 on every write that changes step, part or clock. The nudge's guard. */
	seq: number(),
	clock: GameClockSchema,
	/** When the class entered this part (ms). Stopping the clock never shifts it, unlike `clock.partStartedAt`. */
	enteredAt: optional(number()),
	/** New on every entry to a step and kept across its parts. A group's pace belongs to one. */
	stepEnteredAt: optional(number()),
	/** Total time (ms) the clock stood; game time is `effectiveNow - stoppedMs` (pace.ts). */
	stoppedMs: optional(number()),
	/** The lesson's pause or end stopped the clock, not the teacher's button: resuming runs it again. */
	clockHeld: optional(boolean()),
	/** Present while, and after, the server works for this position; absent when it owes nothing. */
	work: optional(GameWorkSchema),
	status: string(),
	groups: array(GameGroupSchema),
	needs: array(ClassNeedSchema),
	needsState: string(),
	/** +1 whenever the set of needs is replaced. Choices, checks and comparisons carry the version they were made against. */
	needsVersion: number(),
	mix: optional(GameMixSchema),
	/** tableId -> when and which version was sent. No text. */
	sent: optional(record(string(), GameSentSchema)),
	/** Students opened the groups, and one of them took the pen: nobody opens, joins or leaves now. */
	groupsWrote: optional(boolean()),
	/** Present only while the class is at Results. */
	results: optional(NeedsResultsSchema),
	/**
	 * Games that rate: the teacher opens the podium place by place, the last place first. The
	 * places from `from` down are open; `at` is when the last one opened. A place and not a count,
	 * so a proposal hidden meanwhile opens nothing. Absent (older games): every place is shown.
	 */
	podium: optional(object({ from: number(), at: number() })),
	startedAt: number(),
	updatedAt: number(),
});
export type ClassNeedsGame = InferOutput<typeof ClassNeedsGameSchema>;
