import { NEEDS_PART } from '@freedi/shared-types';
import type { ClassNeedsGame } from '@freedi/shared-types';
import { freezesNeeds, needsClassNeeds } from './needsPick';
import { needsGroups } from './seating';
import type { StepHandler } from './stepHandler';

/**
 * The investigation questions: in each round every group chooses a question, then talks about it.
 * What a group chose is on its table; a group that did not choose needs no write (shared `guiding.ts`).
 */

/** The teacher put the step after the needs were picked. */
function isAfterThePick({ plan }: ClassNeedsGame): boolean {
	const placeOf = (stepType: string): number =>
		plan.steps.findIndex(({ type }) => type === stepType);

	return placeOf('needsPick') < placeOf('guiding');
}

export const guiding: StepHandler = {
	refusal: (ctx) => (isAfterThePick(ctx.game) ? needsClassNeeds : needsGroups)(ctx),

	opens: (game, partKey, { partIndex }) => ({
		// After the pick no phone may change what it chose: the points were counted on leaving it.
		...(isAfterThePick(game) ? freezesNeeds() : {}),
		// The first round of a visit: every question is free again.
		...(game.guiding && partKey === NEEDS_PART.ask && partIndex === 0
			? { guiding: { ...game.guiding, visit: game.guiding.visit + 1 } }
			: {}),
	}),
};
