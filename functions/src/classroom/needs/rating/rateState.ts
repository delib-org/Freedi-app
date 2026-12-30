import { NEEDS_PART, NEEDS_REFUSAL, RATING_ROUND } from '@freedi/shared-types';
import type { ClassNeedsGame, NeedsRefusal } from '@freedi/shared-types';
import { isLive } from '../engine/live';
import { partAt } from '../engine/partAt';

/** Where a game stands inside the rating step. */

export const isRatingStep = (game: ClassNeedsGame): boolean => partAt(game).step.type === 'rate';

/** The round the class is in: the first until the groups improve, the second from then on. */
export function roundOf(game: ClassNeedsGame): number {
	const { key } = partAt(game).part;

	return key === NEEDS_PART.improve || key === NEEDS_PART.rateAgain
		? RATING_ROUND.again
		: RATING_ROUND.first;
}

/** The groups improve their proposals now. */
export const isImproving = (game: ClassNeedsGame): boolean =>
	isRatingStep(game) && partAt(game).part.key === NEEDS_PART.improve;

const RATING_PARTS: readonly string[] = [NEEDS_PART.rate, NEEDS_PART.rateAgain];

/** Why no student rates now, or null in a rating part of a live game. */
export function whyNotRating(game: ClassNeedsGame): NeedsRefusal | null {
	if (!isLive(game)) return NEEDS_REFUSAL.notLive;

	return isRatingStep(game) && RATING_PARTS.includes(partAt(game).part.key)
		? null
		: NEEDS_REFUSAL.notNow;
}
