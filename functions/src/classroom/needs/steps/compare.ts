import { MIN_PROPOSALS_TO_COMPARE, NEEDS_PART, NEEDS_REFUSAL } from '@freedi/shared-types';
import type { ClassNeedsGame } from '@freedi/shared-types';
import { dealClassSets } from '../compare/deal';
import { needsGameRef } from '../engine/gameRef';
import { countPoints } from '../pick/needChoices';
import { checkFinals, draftToTake } from '../proposals/finals';
import { isInPlay, readProposals } from '../proposals/proposalStore';
import { freezesNeeds, needsClassNeeds } from './needsPick';
import { GAVE_UP } from './stepHandler';
import type { StepContext, StepHandler, WorkOutcome } from './stepHandler';

/**
 * Step 8: each student gets proposals of other groups and places one under each of their needs.
 * While they do, the server finds which needs each proposal answers: only the results ask.
 */

/** The points once more before the deal: a latecomer picked after the class did. */
async function deal(ctx: StepContext): Promise<WorkOutcome> {
	const { firestore, mainId, now } = ctx;
	await countPoints(ctx);
	const game = (await needsGameRef(firestore, mainId).get()).data() as ClassNeedsGame;

	return (await dealClassSets(firestore, game, now)) ? undefined : GAVE_UP;
}

export const compare: StepHandler = {
	async refusal(ctx) {
		const refused = await needsClassNeeds(ctx);
		if (refused) return refused;
		const proposals = await readProposals(ctx.firestore, ctx.mainId);
		const coming = proposals.filter(
			(proposal) => isInPlay(proposal) || (!proposal.hiddenAt && draftToTake(ctx.game, proposal)),
		);

		return coming.length < MIN_PROPOSALS_TO_COMPARE ? NEEDS_REFUSAL.tooFewProposals : null;
	},

	opens: freezesNeeds,

	worksDuring: [NEEDS_PART.place],

	work: (ctx, partKey) =>
		partKey === NEEDS_PART.dealing ? deal(ctx) : checkFinals(ctx.firestore, ctx.game, ctx.now),
};
