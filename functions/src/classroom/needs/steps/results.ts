import { MIN_PROPOSALS_TO_COMPARE, NEEDS_REFUSAL } from '@freedi/shared-types';
import { isDealCurrent } from '../compare/deal';
import { readFinals } from '../compare/dealStore';
import { countPoints } from '../pick/needChoices';
import { checkFinals } from '../proposals/finals';
import { isInPlay, readProposals } from '../proposals/proposalStore';
import { writeResults } from '../results/writeResults';
import { freezesNeeds, needsClassNeeds } from './needsPick';
import type { StepHandler } from './stepHandler';

/** Step 9: what the class chose, counted once it gets here and again each time it comes back. */
export const results: StepHandler = {
	/** A class with too few proposals to compare still gets its results, without a winner. */
	async refusal(ctx) {
		const refused = await needsClassNeeds(ctx);
		if (refused) return refused;
		const { firestore, mainId, game } = ctx;
		const [proposals, finals] = await Promise.all([
			readProposals(firestore, mainId),
			readFinals(firestore, mainId),
		]);
		const inPlay = proposals.filter(isInPlay);

		return inPlay.length < MIN_PROPOSALS_TO_COMPARE ||
			isDealCurrent(finals, game.needsVersion, inPlay)
			? null
			: NEEDS_REFUSAL.noComparison;
	},

	opens: freezesNeeds,

	async work(ctx) {
		const { firestore, game, now } = ctx;
		await countPoints(ctx);
		await checkFinals(firestore, game, now);
		await writeResults(firestore, game, now);
	},
};
