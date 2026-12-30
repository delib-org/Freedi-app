import type { Firestore } from 'firebase-admin/firestore';
import { PODIUM_CLOSED, scoreGame, usesRating } from '@freedi/shared-types';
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

/** Counting again after a press that came in between; more than this is no longer a coincidence. */
const MAX_COUNTS = 3;

/** Which proposals the teacher took out, as one string to compare. */
async function hiddenNow(firestore: Firestore, mainId: string): Promise<string> {
	const proposals = await readProposals(firestore, mainId);

	return proposals
		.filter(({ hiddenAt }) => hiddenAt !== undefined)
		.map(({ tableId }) => tableId)
		.sort()
		.join();
}

/**
 * Puts the results on the game doc, while the class is at the results. A proposal hidden or put
 * back while they were counted is counted again: a hidden text does not stay on the screen.
 */
export async function writeResults(
	firestore: Firestore,
	game: ClassNeedsGame,
	now: number,
): Promise<void> {
	let hidden = await hiddenNow(firestore, game.mainId);
	for (let count = 1; count <= MAX_COUNTS; count++) {
		await countAndWrite(firestore, game, now);
		const since = await hiddenNow(firestore, game.mainId);
		if (since === hidden) return;
		hidden = since;
	}
}

/** The first count of a game that rates: no place is open yet. Counting again closes nothing. */
const closedPodium = (game: ClassNeedsGame, now: number): Pick<ClassNeedsGame, 'podium'> =>
	usesRating(game.plan) && !game.results ? { podium: { from: PODIUM_CLOSED, at: now } } : {};

async function countAndWrite(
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
			? { change: { results, ...closedPodium(latest, now) } }
			: { refusal: 'moved' },
	);
}
