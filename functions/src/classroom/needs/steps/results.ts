import {
	MIN_PROPOSALS_TO_COMPARE,
	MIN_PROPOSALS_TO_RATE,
	NEEDS_REFUSAL,
	usesRating,
} from '@freedi/shared-types';
import { isDealCurrent } from '../compare/deal';
import { readFinals } from '../compare/dealStore';
import { countPoints } from '../pick/needChoices';
import { checkFinals } from '../proposals/finals';
import { isInPlay, readProposals } from '../proposals/proposalStore';
import { isLetIn } from '../proposals/teacherCheck';
import { readRatings } from '../rating/ratingStore';
import { writeResults } from '../results/writeResults';
import { freezesNeeds, needsClassNeeds } from './needsPick';
import type { StepContext, StepHandler } from './stepHandler';

/** A game that rates: too few proposals to rate, or at least one face given. */
async function wasRated({ firestore, mainId, game }: StepContext): Promise<boolean> {
	const [proposals, ratings] = await Promise.all([
		readProposals(firestore, mainId),
		readRatings(firestore, mainId),
	]);

	return (
		proposals.filter((proposal) => isLetIn(game, proposal)).length < MIN_PROPOSALS_TO_RATE ||
		ratings.some(({ ratings: faces = {} }) => Object.keys(faces).length > 0)
	);
}

/** Step 9: what the class chose, counted once it gets here and again each time it comes back. */
export const results: StepHandler = {
	/** A class with too few proposals to compare still gets its results, without a winner. */
	async refusal(ctx) {
		const refused = await needsClassNeeds(ctx);
		if (refused) return refused;
		const { firestore, mainId, game } = ctx;
		if (usesRating(game.plan)) return (await wasRated(ctx)) ? null : NEEDS_REFUSAL.noComparison;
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
		// A game that rates asks the class, not the AI, which proposal answers its needs.
		if (!usesRating(game.plan)) await checkFinals(firestore, game, now);
		await writeResults(firestore, game, now);
	},
};
