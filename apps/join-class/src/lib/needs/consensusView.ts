import { CONSENSUS_OUTCOME, RESULTS_BASIS } from '@freedi/shared-types';
import type { ClassNeedsGame, NeedsConsensus, NeedsResults } from '@freedi/shared-types';
import { groupName, groupOf } from './groups';
import { wordsOf } from './proposalView';

/**
 * Pure: the results of a game that rates, as the screens draw them (IA needs-consensus 6.7).
 * A winning proposal, the leading proposals as equals, or no agreement yet; and who stands on the
 * podium's three places.
 */

const SCORE_SCALE = 100;

/** The score as it is shown: from -100 to 100. It is stored from -1 to 1. */
export const shownScore = (score: number): number => {
	const shown = Math.round(score * SCORE_SCALE);

	// "-0" is no score a student should read.
	return shown === 0 ? 0 : shown;
};

/** "+42", "0", "−12": a real minus sign, and a plus so a positive score is told from a count. */
export function scoreText(score: number): string {
	const shown = shownScore(score);
	if (shown === 0) return '0';

	return shown > 0 ? `+${shown}` : `−${Math.abs(shown)}`;
}

export type Outcome = 'winner' | 'leading' | 'none' | 'unranked';

const OUTCOMES: Record<string, Outcome> = {
	[CONSENSUS_OUTCOME.winner]: 'winner',
	[CONSENSUS_OUTCOME.leading]: 'leading',
	[CONSENSUS_OUTCOME.none]: 'none',
	[CONSENSUS_OUTCOME.unranked]: 'unranked',
};

/** The results of a game that rates, or null for a game that compared (or has no results yet). */
export function consensusOf(results: NeedsResults | undefined): NeedsConsensus | null {
	return results?.basis === RESULTS_BASIS.consensus ? (results.consensus ?? null) : null;
}

export interface ScoredProposal {
	tableId: string;
	/** The group's name, from Results on. */
	group: string;
	/** The text, when this screen may read it. */
	text: string;
	ranked: boolean;
	/** -1..1; null without enough ratings. */
	score: number | null;
	n: number;
	N: number;
	/** How many gave each face, from "disliked" to "liked". */
	faces: number[];
}

export interface ConsensusView {
	outcome: Outcome;
	/** The winning proposal, or the leading ones as equals; empty when the class does not agree. */
	top: ScoredProposal[];
	/** The other proposals, by score; those without enough ratings last. */
	others: ScoredProposal[];
	goalReached: boolean;
}

type GameResults = Pick<ClassNeedsGame, 'groups'> & { results: NeedsResults };

/** `textOf` reads a text this screen holds: the teacher's reads every group's, a phone only the winners'. */
export function consensusView(
	game: GameResults,
	consensus: NeedsConsensus,
	textOf: (tableId: string) => string = () => '',
): ConsensusView {
	const { results } = game;
	const winnerText = new Map(results.winners?.map(({ tableId, body }) => [tableId, wordsOf(body)]));
	const all = consensus.proposals.map((one): ScoredProposal => {
		const group = groupOf(game, one.tableId);

		return {
			tableId: one.tableId,
			group: group ? groupName(group.nameIndex) : '',
			// The rated text; a game from before it was kept reads what it read then.
			text: one.body ? wordsOf(one.body) : (winnerText.get(one.tableId) ?? textOf(one.tableId)),
			ranked: one.ranked,
			score: one.ranked ? (one.score ?? 0) : null,
			n: one.n,
			N: one.N,
			faces: one.faces,
		};
	});
	const topIds = results.winnerIds.length > 0 ? results.winnerIds : consensus.leadingIds;
	const isTop = ({ tableId }: ScoredProposal): boolean => topIds.includes(tableId);

	return {
		outcome: OUTCOMES[consensus.outcome] ?? 'none',
		top: all.filter(isTop),
		others: all.filter((one) => !isTop(one)),
		goalReached: results.goal.reached,
	};
}

/** Places a podium has. */
export const PODIUM_PLACES = 3;

export interface PodiumStep {
	place: number;
	/** More than one when their scores are equal, or when they lead together. */
	proposals: ScoredProposal[];
}

/**
 * The first three places, as in the Olympic games: proposals that share a place push the next one
 * down. The leading proposals share the first place, so a gap that means nothing makes no winner.
 * Empty when the class does not agree on any proposal: nobody stands on a podium then.
 */
export function podiumOf({ top, others }: Pick<ConsensusView, 'top' | 'others'>): PodiumStep[] {
	if (top.length === 0) return [];
	const steps: PodiumStep[] = [{ place: 1, proposals: top }];
	let standing = top.length;
	let lastScore: number | null = null;
	for (const proposal of others) {
		if (proposal.score === null) continue;
		const score = shownScore(proposal.score);
		if (score === lastScore) {
			steps[steps.length - 1].proposals.push(proposal);
		} else {
			if (standing >= PODIUM_PLACES) break;
			steps.push({ place: standing + 1, proposals: [proposal] });
			lastScore = score;
		}
		standing += 1;
	}

	return steps;
}

/** One group's proposal among the results, or null when it was not in play. */
export function ownResult(view: ConsensusView, tableId: string | undefined) {
	return [...view.top, ...view.others].find((one) => one.tableId === tableId) ?? null;
}

/** Where a score stands on the line from -100 to 100, as a share 0..1 of its length. */
export const scoreShare = (score: number): number => Math.min(1, Math.max(0, (score + 1) / 2));
