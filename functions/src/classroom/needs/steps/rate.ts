import {
	MIN_PROPOSALS_TO_RATE,
	NEEDS_PART,
	NEEDS_REFUSAL,
	RATING_ROUND,
} from '@freedi/shared-types';
import type { ClassNeedsGame } from '@freedi/shared-types';
import { needsGameRef } from '../engine/gameRef';
import { countPoints } from '../pick/needChoices';
import { enterFinals } from '../proposals/entry';
import { draftToTake, takeDrafts } from '../proposals/finals';
import { isInPlay, readProposals } from '../proposals/proposalStore';
import { dealRatingSets } from '../rating/handOut';
import { buildMarks } from '../rating/marks';
import { freezesNeeds, needsClassNeeds } from './needsPick';
import { GAVE_UP } from './stepHandler';
import type { StepContext, StepHandler, WorkOutcome } from './stepHandler';

/**
 * Step 8 of a game that rates (IA needs-consensus): each student gives faces to proposals of
 * other groups, the groups improve theirs with what the class marked as missing, and the class
 * rates again. Leaving step 7 may not have run its close, so nothing here counts on it.
 */

/**
 * The texts as they stand, each with its entry check, then a set for every student. The points
 * are counted once more first: a latecomer picked after the class did.
 */
async function handOut(ctx: StepContext, round: number): Promise<WorkOutcome> {
	const { firestore, mainId, now } = ctx;
	if (round === RATING_ROUND.first) await countPoints(ctx);
	const game = (await needsGameRef(firestore, mainId).get()).data() as ClassNeedsGame;
	// What is on a group's screen when its time ends is its proposal, also when it sent before.
	await takeDrafts(firestore, game, now);
	await enterFinals(firestore, game, now);

	return (await dealRatingSets(firestore, { game, round, now })) ? undefined : GAVE_UP;
}

export const rate: StepHandler = {
	async refusal(ctx) {
		const refused = await needsClassNeeds(ctx);
		if (refused) return refused;
		const proposals = await readProposals(ctx.firestore, ctx.mainId);
		const coming = proposals.filter(
			(proposal) => isInPlay(proposal) || (!proposal.hiddenAt && draftToTake(ctx.game, proposal)),
		);

		return coming.length < MIN_PROPOSALS_TO_RATE ? NEEDS_REFUSAL.tooFewProposals : null;
	},

	opens: freezesNeeds,

	worksDuring: [NEEDS_PART.improve, NEEDS_PART.rateAgain],

	// Lane 3: `gather` takes over the points, drafts and finals from `handOut`; until then it has
	// nothing to do and ends at once, and `teacherRead` waits for the teacher's press alone.
	async work(ctx, partKey) {
		if (partKey === NEEDS_PART.dealing) return handOut(ctx, RATING_ROUND.first);
		if (partKey === NEEDS_PART.improve) return buildMarks(ctx.firestore, ctx.game, ctx.now);
		if (partKey === NEEDS_PART.rateAgain) {
			// A class with too little to rate goes on with what it has: the clock is running.
			await handOut(ctx, RATING_ROUND.again);
		}

		return undefined;
	},
};
