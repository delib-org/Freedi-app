import { NEEDS_PART, NEEDS_REFUSAL, opensGroups } from '@freedi/shared-types';
import type { StepContext, StepHandler } from './stepHandler';
import { codeGroups, seatClass } from '../seats/seatClass';

/**
 * Step 4: the server divides the class while the clock runs. The close does it once more, so a
 * student who came in meanwhile, or a seating that failed, is not left without a group.
 * Where students open the groups themselves, only the close seats anybody.
 */

const seat = async ({ firestore, game, now }: StepContext): Promise<void> => {
	await seatClass(firestore, game, { now });
};

export const seating: StepHandler = {
	worksDuring: [NEEDS_PART.seat],
	work: (ctx) =>
		opensGroups(ctx.game.plan) ? codeGroups(ctx.firestore, ctx.mainId, ctx.now) : seat(ctx),
	close: seat,
};

/**
 * Every step after the seating is played in groups. A class that opens its own groups may leave
 * the dividing step with none: closing it divides them.
 */
export const needsGroups: NonNullable<StepHandler['refusal']> = async ({ game }) => {
	const isDividing = game.plan.steps[game.stepIndex]?.type === 'seating';
	if (game.groups.length > 0 || (opensGroups(game.plan) && isDividing)) return null;

	return NEEDS_REFUSAL.noGroups;
};
