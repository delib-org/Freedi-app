import {
	DEFAULT_READ_SECONDS,
	NEEDS_PART,
	RATING_ROUND,
	finishedFirstSet,
} from '@freedi/shared-types';
import type {
	ClassNeed,
	ClassNeedsGame,
	ClassProposalRatings,
	RatingCard,
} from '@freedi/shared-types';
import { partAt } from './gameState';

/** Pure: the rating step as one phone reads it. The server decides what is in a hand. */

const MS_PER_SECOND = 1000;
const NEED_NUMBER_FROM = 1;

type Faces = Readonly<Record<string, number>>;

/** The class rates now: before the groups improve, or after. */
export function isRatingOpen(game: Pick<ClassNeedsGame, 'plan' | 'stepIndex' | 'partIndex'>) {
	const key = partAt(game)?.key;

	return key === NEEDS_PART.rate || key === NEEDS_PART.rateAgain;
}

/** 1 until the groups improve, 2 from then on: the same rule as the server's. */
export function ratingRoundOf(game: Pick<ClassNeedsGame, 'plan' | 'stepIndex' | 'partIndex'>) {
	const key = partAt(game)?.key;

	return key === NEEDS_PART.improve || key === NEEDS_PART.rateAgain
		? RATING_ROUND.again
		: RATING_ROUND.first;
}

/** A missing need is marked only while the class rates for the first time. */
export const marksMissing = (game: Pick<ClassNeedsGame, 'plan' | 'stepIndex' | 'partIndex'>) =>
	partAt(game)?.key === NEEDS_PART.rate;

/** The keys that have a face. Taken when the hand changes, so a card never jumps under a finger. */
export function ratedKeys(cards: readonly RatingCard[], faces: Faces): Set<string> {
	return new Set(cards.filter(({ key }) => key in faces).map(({ key }) => key));
}

export interface RatingHand {
	/** To rate, in the order handed out; also what was rated since the hand last changed. */
	open: RatingCard[];
	/** Rated before that, the newest first. */
	folded: RatingCard[];
	/** How far the student is: in the first set while it is open, then in all they hold. */
	progress: { rated: number; of: number };
	/** The first set of this round has a face on every card: the minimum is done. */
	firstSetDone: boolean;
	/** Every proposal in hand has a face: more may be asked for. */
	allRated: boolean;
	/** Proposals the server can still hand to this student. */
	left: number;
}

export function ratingHand(
	doc: Pick<ClassProposalRatings, 'cards' | 'left'>,
	faces: Faces,
	folded: ReadonlySet<string>,
	round: number,
): RatingHand {
	const { cards } = doc;
	const hasFace = ({ key }: RatingCard): boolean => key in faces;
	const firstSetDone = finishedFirstSet(cards, faces, round) === true;
	const ofRound = cards.filter((card) => card.round === round);
	const firstSet = Math.min(...ofRound.map(({ set }) => set));
	const inFirstSet = !firstSetDone && ofRound.length > 0;
	const counted = inFirstSet ? ofRound.filter(({ set }) => set === firstSet) : cards;

	return {
		open: cards.filter(({ key }) => !folded.has(key)),
		folded: cards.filter(({ key }) => folded.has(key)).reverse(),
		progress: { rated: counted.filter(hasFace).length, of: counted.length },
		firstSetDone,
		allRated: cards.every(hasFace),
		left: doc.left,
	};
}

/**
 * When the faces of a card without one wake up (server ms): the proposal must have been on
 * screen long enough to be read. The i-th face of a set needs i reading times since the set came.
 */
export function readyAt(
	card: RatingCard,
	cards: readonly RatingCard[],
	faces: Faces,
	game: Pick<ClassNeedsGame, 'plan' | 'enteredAt'>,
): number {
	const readMs = (game.plan.rules.readSeconds ?? DEFAULT_READ_SECONDS) * MS_PER_SECOND;
	const given = cards.filter(({ set, key }) => set === card.set && key in faces).length;

	return Math.max(card.at, game.enteredAt ?? 0) + readMs * (given + 1);
}

const numberOf = ({ needId }: ClassNeed): number => Number(needId.slice(NEED_NUMBER_FROM)) || 0;

/** "Which need is missing?": my three first, in my order, then the others by their number. */
export function missingChoices(needs: readonly ClassNeed[], picks: readonly string[]): ClassNeed[] {
	const mine = picks.flatMap((id) => needs.find(({ needId }) => needId === id) ?? []);
	const others = needs
		.filter(({ needId }) => !picks.includes(needId))
		.sort((a, b) => numberOf(a) - numberOf(b));

	return [...mine, ...others];
}

export interface RatingLine {
	key: string;
	params?: Record<string, number>;
	/** "n more proposals" may be asked for. */
	more?: number;
}

/** The one line under the list: what is saved, how far the student is, what is left to do. */
export function ratingLine(
	hand: RatingHand,
	{ round, over, retrying }: { round: number; over: boolean; retrying: boolean },
): RatingLine {
	const again = round === RATING_ROUND.again;
	if (retrying) return { key: 'needs.rate.retrying' };
	if (over) return { key: again ? 'needs.rate.over' : 'needs.clock.over' };
	if (!hand.allRated) {
		return { key: 'needs.rate.progress', params: { n: hand.progress.rated, m: hand.progress.of } };
	}
	if (hand.left > 0) return { key: 'needs.rate.open', more: hand.left };

	return { key: again ? 'needs.rate.done' : 'needs.rate.done_first' };
}
