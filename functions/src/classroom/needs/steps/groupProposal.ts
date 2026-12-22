import { NEEDS_PART } from '@freedi/shared-types';
import { takeDrafts } from '../proposals/finals';
import { freezesNeeds, needsClassNeeds } from './needsPick';
import type { StepHandler } from './stepHandler';

/** Step 7: a round of ideas, then each group writes one proposal and sends it. */
export const groupProposal: StepHandler = {
	refusal: needsClassNeeds,

	/** A class that comes back to improve what it sent goes on writing. */
	landsOn: ({ sent }) => (Object.keys(sent ?? {}).length > 0 ? NEEDS_PART.write : null),

	opens: freezesNeeds,

	close: ({ firestore, game, now }) => takeDrafts(firestore, game, now),
};
