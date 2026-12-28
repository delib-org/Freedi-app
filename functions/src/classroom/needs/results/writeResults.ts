import type { Firestore } from 'firebase-admin/firestore';
import { scoreGame, usesRating } from '@freedi/shared-types';
import type {
	ClassComparison,
	ClassNeedsFinals,
	ClassNeedsGame,
	NeedsResults,
} from '@freedi/shared-types';
import { isDealCurrent } from '../compare/deal';
import { readComparisons, readFinals } from '../compare/dealStore';
import { changeGame } from '../engine/gameRef';
import { partAt } from '../engine/partAt';
import { readChoices } from '../pick/needChoices';
import { coverageOfSent, isInPlay, readProposals } from '../proposals/proposalStore';
import type { SentGroupProposal } from '../proposals/proposalStore';
import { consensusResultsOf } from './writeConsensusResults';

/** What the class did, as places, champions and the class goal. The maths is in shared-types. */

/** The key a proposal was dealt under; one that was never dealt is scored under its group's id. */
function keysOf(finals: ClassNeedsFinals | null): (tableId: string) => string {
	const keys = new Map(finals?.proposals.map(({ tableId, key }) => [tableId, key]));

	return (tableId) => keys.get(tableId) ?? tableId;
}

const toScore = ({ needsVersion, rows, dealt, placements = {} }: ClassComparison) => ({
	needsVersion,
	rows,
	dealt: dealt.map(({ key }) => key),
	placements,
});

/** With a deal, only what was compared has a place: a proposal shown again after it was not. */
function scored(inPlay: readonly SentGroupProposal[], finals: ClassNeedsFinals | null) {
	return finals
		? inPlay.filter(({ tableId }) => finals.proposals.some((final) => final.tableId === tableId))
		: inPlay;
}

async function resultsOf(
	firestore: Firestore,
	{ mainId, needs, needsVersion, plan }: ClassNeedsGame,
	now: number,
): Promise<NeedsResults> {
	const [proposals, stored, comparisons, choices] = await Promise.all([
		readProposals(firestore, mainId),
		readFinals(firestore, mainId),
		readComparisons(firestore, mainId),
		readChoices(firestore, mainId),
	]);
	const inPlay = proposals.filter(isInPlay);
	// Placements on a text that was replaced meanwhile say nothing about the new one.
	const finals = isDealCurrent(stored, needsVersion, inPlay) ? stored : null;
	const keyOf = keysOf(finals);

	const { results } = scoreGame({
		needIds: needs.map(({ needId }) => needId),
		needsVersion,
		choices,
		finals: scored(inPlay, finals).map((proposal) => ({
			key: keyOf(proposal.tableId),
			tableId: proposal.tableId,
			coverage: coverageOfSent(proposal, needsVersion) ?? {},
		})),
		comparisons: finals ? comparisons.map(toScore) : [],
		pickPoints: plan.rules.pickPoints,
		goalShare: plan.rules.goalShare,
		dealtCount: plan.rules.dealtCount,
		now,
	});

	return {
		...results,
		winners: winnersOf(
			inPlay.filter(({ tableId }) => results.winnerIds.includes(tableId)),
			needs,
			needsVersion,
		),
	};
}

/** What the winners wrote and, when it was checked, which needs it answers. Of winners only. */
function winnersOf(
	winners: readonly SentGroupProposal[],
	needs: ClassNeedsGame['needs'],
	needsVersion: number,
): NonNullable<NeedsResults['winners']> {
	return winners.map((proposal) => {
		const { tableId, sent } = proposal;
		const coverage = coverageOfSent(proposal, needsVersion);
		if (!coverage) return { tableId, body: sent.body };
		const answered = needs
			.map(({ needId }) => needId)
			.filter((needId) => (coverage[needId] ?? 0) > 0);

		return { tableId, body: sent.body, answered };
	});
}

/** Puts the results on the game doc, while the class is at the results. */
export async function writeResults(
	firestore: Firestore,
	game: ClassNeedsGame,
	now: number,
): Promise<void> {
	const results = await (usesRating(game.plan) ? consensusResultsOf : resultsOf)(
		firestore,
		game,
		now,
	);
	await changeGame(firestore, game.mainId, now, (latest) =>
		partAt(latest).step.type === 'results' && latest.needsVersion === game.needsVersion
			? { change: { results } }
			: { refusal: 'moved' },
	);
}
