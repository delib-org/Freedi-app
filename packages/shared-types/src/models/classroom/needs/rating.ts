import {
	DEFAULT_MIN_RATINGS,
	DEFAULT_MIN_RATINGS_SHARE,
	DEFAULT_RATE_BATCH,
	NEEDS_PART,
} from './gamePlan';
import type { GameRules } from './gamePlan';
import type { ClassNeedsGame } from './needsGameModel';
import { shuffled } from './seating';
import type { Rng } from './seating';

/**
 * Needs game: rating the proposals with five faces (IA needs-consensus 6.2). Pure. The server
 * hands out the sets; a phone never chooses what it rates. A proposal is known here by the
 * key of its CURRENT text: a text that changed has a new key, so nothing of the old one counts.
 */

/** The five faces, from "disliked" to "liked". */
export const RATING_FACES: readonly number[] = [-1, -0.5, 0, 0.5, 1];
/** Rating needs at least this many proposals in play; below it the class goes on to the results. */
export const MIN_PROPOSALS_TO_RATE = 2;
/** The answer "it misses nothing" to "which need does this proposal miss?". */
export const MISSING_NOTHING = 'none';
/** What the class marked is shown to a group only when at least this many students rated its proposal. */
export const MARKS_MIN_RATERS = 3;
/** A need is named to the group only when at least this many marked it: one mark points at one student. */
export const MARKS_MIN_SAME = 2;
/** The longest comment on a classmate's proposal. */
export const RATING_COMMENT_MAX_CHARS = 120;
/** A student who gave at least this many proposals one and the same face is counted for the teacher. */
export const SAME_FACE_MIN_RATINGS = 5;
/** The two times the class rates: before the groups improve, and after. */
export const RATING_ROUND = { first: 1, again: 2 } as const;

/**
 * The round the class is in: the first until the groups improve, the second from then on. By the
 * place in the step and not by the part's key: the teacher's check comes before both rounds.
 */
export function ratingRoundOf({
	plan,
	stepIndex,
	partIndex,
}: Pick<ClassNeedsGame, 'plan' | 'stepIndex' | 'partIndex'>): number {
	const parts = plan.steps[stepIndex]?.parts ?? [];
	const improve = parts.findIndex(({ key }) => key === NEEDS_PART.improve);

	return improve >= 0 && partIndex >= improve ? RATING_ROUND.again : RATING_ROUND.first;
}

export function isRatingFace(value: unknown): value is number {
	return typeof value === 'number' && RATING_FACES.includes(value);
}

/** Proposals handed out at one time. */
export const rateBatchOf = (rules: Pick<GameRules, 'rateBatch'>): number =>
	Math.max(1, Math.round(rules.rateBatch ?? DEFAULT_RATE_BATCH));

/** Ratings a proposal needs to be ranked: a share of the class, and never fewer than the floor. */
export function minRatingsOf(
	rules: Pick<GameRules, 'minRatings' | 'minRatingsShare'>,
	students: number,
): number {
	const share = rules.minRatingsShare ?? DEFAULT_MIN_RATINGS_SHARE;

	return Math.max(rules.minRatings ?? DEFAULT_MIN_RATINGS, Math.ceil(students * share));
}

/** A proposal in play, in its current text. */
export interface RateProposal {
	key: string;
	tableId: string;
}

export interface HandOutInput {
	/** Only proposals in play, each under the key of its current text. */
	proposals: readonly RateProposal[];
	/** The student's group at this moment; null = none. */
	tableId: string | null;
	/** Keys this student has in hand or has rated. */
	seen: ReadonlySet<string>;
	/** Per key: ratings so far, and cards handed out that may still be rated. Absent = 0. */
	load: Readonly<Record<string, number>>;
	/** How many to hand out. */
	count: number;
}

export interface HandOut {
	keys: string[];
	/** Proposals this student could still get after these. */
	left: number;
}

/**
 * One set: the proposals the student has not seen, the least rated first, ties by chance.
 * Never their own group's. Fewer than `count` when the class has no more.
 */
export function handOutSet(input: HandOutInput, rng: Rng): HandOut {
	const { proposals, tableId, seen, load, count } = input;
	const eligible = proposals.filter(
		(proposal) => proposal.tableId !== tableId && !seen.has(proposal.key),
	);
	const keys = shuffled(eligible, rng)
		.sort((a, b) => (load[a.key] ?? 0) - (load[b.key] ?? 0))
		.slice(0, Math.max(0, count))
		.map(({ key }) => key);

	return { keys, left: eligible.length - keys.length };
}

export interface ClassHandStudent {
	uid: string;
	tableId: string | null;
	seen: ReadonlySet<string>;
	/** How many this student gets: the batch, less what they still hold. */
	count: number;
}

export interface ClassHandOut {
	sets: Map<string, HandOut>;
	/** The load after everything was handed out. */
	load: Record<string, number>;
}

/**
 * A set for every student at once, as when a rating part opens. Students go in a shuffled
 * order and each set raises the load, so the proposals end up with about the same number.
 */
export function handOutClass(
	students: readonly ClassHandStudent[],
	proposals: readonly RateProposal[],
	startLoad: Readonly<Record<string, number>>,
	rng: Rng,
): ClassHandOut {
	const load: Record<string, number> = { ...startLoad };
	const sets = new Map<string, HandOut>();
	for (const { uid, tableId, seen, count } of shuffled(students, rng)) {
		const set = handOutSet({ proposals, tableId, seen, load, count }, rng);
		for (const key of set.keys) load[key] = (load[key] ?? 0) + 1;
		sets.set(uid, set);
	}

	return { sets, load };
}

/** What one student did while rating: the server's view of their rating doc. */
export interface StudentRatings {
	uid: string;
	/** Their group now: a face for its proposal does not count, also one given before they moved. */
	tableId: string | null;
	/** key -> face. */
	ratings: Readonly<Record<string, number>>;
	/** key -> need id, or MISSING_NOTHING. */
	missing?: Readonly<Record<string, string>>;
}

/** True when this student's face for this proposal counts. */
export function countsFor(student: StudentRatings, proposal: RateProposal): boolean {
	return student.tableId !== proposal.tableId && isRatingFace(student.ratings[proposal.key]);
}

export interface MissingCounts {
	/** needId -> how many students marked it as missing. Empty under the floor. */
	counts: Record<string, number>;
	/** False when too few students rated the proposal for "the class" to say anything. */
	enough: boolean;
}

/**
 * What the class marked as missing in one proposal: per need, how many students. No names.
 * Only marks of students whose face counts. Under the floor nothing is shown, and a need that
 * one student marked is left out: in a small class the group would guess who it was.
 */
export function missingCounts(
	proposal: RateProposal,
	students: readonly StudentRatings[],
	needIds: readonly string[],
	minRaters: number = MARKS_MIN_RATERS,
): MissingCounts {
	const raters = students.filter((student) => countsFor(student, proposal));
	if (raters.length < minRaters) return { counts: {}, enough: false };
	const known = new Set(needIds);
	const counts: Record<string, number> = {};
	for (const { missing = {} } of raters) {
		const needId = missing[proposal.key];
		if (needId !== undefined && known.has(needId)) counts[needId] = (counts[needId] ?? 0) + 1;
	}

	const shared = Object.entries(counts).filter(([, marked]) => marked >= MARKS_MIN_SAME);

	return { counts: Object.fromEntries(shared), enough: true };
}

/** One face for everything: at least SAME_FACE_MIN_RATINGS faces, all the same. */
export function gaveOneFace(faces: readonly number[]): boolean {
	return faces.length >= SAME_FACE_MIN_RATINGS && faces.every((face) => face === faces[0]);
}

/** A card as far as the first-set rule needs it. */
export interface HeldCard {
	key: string;
	round: number;
	set: number;
}

/**
 * The first set of a round is the minimum for everyone. Null: the student holds no card of
 * this round. Otherwise whether every card of the round's first set has a face.
 */
export function finishedFirstSet(
	cards: readonly HeldCard[],
	ratings: Readonly<Record<string, number>>,
	round: number,
): boolean | null {
	const ofRound = cards.filter((card) => card.round === round);
	if (ofRound.length === 0) return null;
	const first = Math.min(...ofRound.map((card) => card.set));

	return ofRound.filter((card) => card.set === first).every((card) => card.key in ratings);
}
