import { NEEDS_PART, NEEDS_REFUSAL } from '@freedi/shared-types';
import type { StepContext, StepHandler } from './stepHandler';
import { seatClass } from '../seats/seatClass';

/**
 * Step 4: the server divides the class while the clock runs. The close does it once more, so a
 * student who came in meanwhile, or a seating that failed, is not left without a group.
 */

const seat = async ({ firestore, game, now }: StepContext): Promise<void> => {
	await seatClass(firestore, game, { now });
};

export const seating: StepHandler = {
	worksDuring: [NEEDS_PART.seat],
	work: seat,
	close: seat,
};

/** Every step after the seating is played in groups. */
export const needsGroups: NonNullable<StepHandler['refusal']> = async ({ game }) =>
	game.groups.length > 0 ? null : NEEDS_REFUSAL.noGroups;
