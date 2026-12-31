import {
	MIN_PROPOSALS_TO_RATE,
	NEEDS_PART,
	NEEDS_REFUSAL,
	RATING_ROUND,
} from '@freedi/shared-types';
import type { ClassGroupProposal, ClassNeedsGame } from '@freedi/shared-types';
import { needsGameRef } from '../engine/gameRef';
import { partAt } from '../engine/partAt';
import { countPoints } from '../pick/needChoices';
import { enterFinals } from '../proposals/entry';
import { draftToTake, takeDrafts } from '../proposals/finals';
import { isInPlay, readProposals } from '../proposals/proposalStore';
import { teacherChecks } from '../proposals/teacherCheck';
import { dealRatingSets } from '../rating/handOut';
import { buildMarks } from '../rating/marks';
import { roundOf } from '../rating/rateState';
import { freezesNeeds, needsClassNeeds } from './needsPick';
import { GAVE_UP } from './stepHandler';
import type { StepContext, StepHandler, WorkOutcome } from './stepHandler';

/**
 * Step 8 of a game that rates (IA needs-consensus): each student gives faces to proposals of
 * other groups, the groups improve theirs with what the class marked as missing, the class
 * stops while the teacher reads the new texts, and rates again texts that no longer change. Leaving step 7 may not have run its close, so nothing here counts on it.
 */

/**
 * What each group has when the time is over: the points are counted once more (a latecomer
 * picked after the class did), drafts are taken and every text gets its entry check.
 */
async function collect(ctx: StepContext, withPoints: boolean): Promise<void> {
	const { firestore, mainId, now } = ctx;
	if (withPoints) await countPoints(ctx);
	const game = (await needsGameRef(firestore, mainId).get()).data() as ClassNeedsGame;
	// What is on a group's screen when its time ends is its proposal, also when it sent before.
	await takeDrafts(firestore, game, now);
	await enterFinals(firestore, game, now);
}

/** A set for every student. In a game with the teacher's check, of what she let through only. */
async function handOut(ctx: StepContext, round: number): Promise<WorkOutcome> {
	const { firestore, mainId, now } = ctx;
	const game = (await needsGameRef(firestore, mainId).get()).data() as ClassNeedsGame;

	return (await dealRatingSets(firestore, { game, round, now })) ? undefined : GAVE_UP;
}

/** Games started before the teacher's check have no part of its own for collecting. */
const gathers = (game: ClassNeedsGame): boolean =>
	partAt(game).step.parts.some(({ key }) => key === NEEDS_PART.gather);

export const rate: StepHandler = {
	async refusal(ctx) {
		const refused = await needsClassNeeds(ctx);
		if (refused) return refused;
		const proposals = await readProposals(ctx.firestore, ctx.mainId);
		// With her check she decides on every sent text, also one the entry check returned.
		const isComing = (proposal: ClassGroupProposal): boolean =>
			teacherChecks(ctx.game) ? !proposal.hiddenAt && Boolean(proposal.sent) : isInPlay(proposal);
		const coming = proposals.filter(
			(proposal) => isComing(proposal) || (!proposal.hiddenAt && draftToTake(ctx.game, proposal)),
		);

		return coming.length < MIN_PROPOSALS_TO_RATE ? NEEDS_REFUSAL.tooFewProposals : null;
	},

	opens: freezesNeeds,

	worksDuring: [NEEDS_PART.improve, NEEDS_PART.rateAgain],

	// `teacherRead` has no work: it waits for the teacher's press alone.
	async work(ctx, partKey) {
		if (partKey === NEEDS_PART.gather) {
			return collect(ctx, roundOf(ctx.game) === RATING_ROUND.first);
		}
		if (partKey === NEEDS_PART.dealing) {
			if (!gathers(ctx.game)) await collect(ctx, true);

			return handOut(ctx, RATING_ROUND.first);
		}
		if (partKey === NEEDS_PART.improve) return buildMarks(ctx.firestore, ctx.game, ctx.now);
		if (partKey === NEEDS_PART.rateAgain) {
			// What the teacher let through at the stop before it; nothing is collected from here on.
			// A class with too little to rate goes on with what it has: the clock is running.
			await handOut(ctx, RATING_ROUND.again);
		}

		return undefined;
	},
};
