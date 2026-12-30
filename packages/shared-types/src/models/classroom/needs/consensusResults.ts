import { calcAgreement } from '../../../utils/consensusCalculation';
import { DEFAULT_CLOSE_SCORE, DEFAULT_GOAL_SCORE } from './gamePlan';
import type { GameRules } from './gamePlan';
import { RATING_FACES, countsFor, minRatingsOf } from './rating';
import type { RateProposal, StudentRatings } from './rating';
import { SCORE_EPSILON } from './scoring';

/**
 * Needs game: the result of the rating (IA needs-consensus 2, 6.7). The score of a proposal
 * is the Freedi consensus score, `calcAgreement`, the same function every app uses: nothing
 * of the formula is copied here. Pure; run on the server only, phones display.
 */

/** How the class's rating ended. Plain strings on the wire. */
export const CONSENSUS_OUTCOME = {
	/** One proposal is clearly ahead. */
	winner: 'winner',
	/** The first is not clearly ahead: the proposals close to it are shown as equals. */
	leading: 'leading',
	/** The best score is 0 or below: the class does not agree on any proposal yet. */
	none: 'none',
	/** No proposal has enough ratings. */
	unranked: 'unranked',
} as const;

export interface RatedGroupProposal extends RateProposal {
	/** Members of the group that wrote it: they are not among those who could rate it. */
	groupSize: number;
}

/** What the ratings of one proposal add up to. */
export interface RatingTally {
	sum: number;
	sumSquares: number;
	n: number;
	/** How many gave each face, in the order of RATING_FACES. */
	faces: number[];
}

export function tallyRatings(
	proposal: RateProposal,
	students: readonly StudentRatings[],
): RatingTally {
	const tally: RatingTally = { sum: 0, sumSquares: 0, n: 0, faces: RATING_FACES.map(() => 0) };
	for (const student of students) {
		if (!countsFor(student, proposal)) continue;
		const face = student.ratings[proposal.key];
		tally.sum += face;
		tally.sumSquares += face * face;
		tally.n += 1;
		tally.faces[RATING_FACES.indexOf(face)] += 1;
	}

	return tally;
}

export interface ProposalConsensus {
	tableId: string;
	/** False: not enough ratings, so no score. */
	ranked: boolean;
	/** The consensus score, -1..1. Absent when not ranked. */
	score?: number;
	/** Students who rated it. */
	n: number;
	/** Students who could have: the class without the group that wrote it. */
	N: number;
	faces: number[];
}

export interface ConsensusResult {
	/** Ranked proposals by score, highest first; then the unranked, by group. */
	proposals: ProposalConsensus[];
	outcome: string;
	/** One id when a proposal won, else none. */
	winnerIds: string[];
	/** Two or more when the first is not clearly ahead, else none. */
	leadingIds: string[];
	/** `best` is the highest score, or null when no proposal is ranked. */
	goal: { score: number; best: number | null; reached: boolean };
	minRatings: number;
}

export interface ConsensusInput {
	/** Proposals in play, each under the key of its current text. */
	proposals: readonly RatedGroupProposal[];
	students: readonly StudentRatings[];
	/** Students in the game. */
	studentCount: number;
	rules: Pick<GameRules, 'minRatings' | 'minRatingsShare' | 'goalScore' | 'closeScore'>;
}

function consensusOf(
	proposal: RatedGroupProposal,
	tally: RatingTally,
	studentCount: number,
	minRatings: number,
): ProposalConsensus {
	// More raters than the class is said to hold means the count is behind, not the raters.
	const population = Math.max(studentCount - proposal.groupSize, tally.n, 1);
	const base = { tableId: proposal.tableId, n: tally.n, N: population, faces: tally.faces };
	if (tally.n < minRatings) return { ...base, ranked: false };

	return {
		...base,
		ranked: true,
		score: calcAgreement(tally.sum, tally.sumSquares, tally.n, population),
	};
}

const byGroup = (a: ProposalConsensus, b: ProposalConsensus): number =>
	a.tableId < b.tableId ? -1 : a.tableId > b.tableId ? 1 : 0;

const scoreOf = ({ score = 0 }: ProposalConsensus): number => score;

/** The proposals the class agrees on enough to talk about: a positive score, close to the first. */
function leadersOf(ranked: readonly ProposalConsensus[], closeScore: number): ProposalConsensus[] {
	const agreed = ranked.filter((proposal) => scoreOf(proposal) > SCORE_EPSILON);
	const [first] = agreed;

	return first
		? agreed.filter((one) => scoreOf(first) - scoreOf(one) <= closeScore + SCORE_EPSILON)
		: [];
}

/**
 * Scores, then one winner, or the leading proposals, or no agreement. The first wins only
 * when it leads the second by more than `closeScore`; no winner is forced.
 */
export function consensusResults(input: ConsensusInput): ConsensusResult {
	const { rules, studentCount } = input;
	const minRatings = minRatingsOf(rules, studentCount);
	const all = input.proposals.map((proposal) =>
		consensusOf(proposal, tallyRatings(proposal, input.students), studentCount, minRatings),
	);
	const ranked = all
		.filter(({ ranked: isRanked }) => isRanked)
		.sort((a, b) => scoreOf(b) - scoreOf(a) || byGroup(a, b));
	const unranked = all.filter(({ ranked: isRanked }) => !isRanked).sort(byGroup);
	const leaders = leadersOf(ranked, rules.closeScore ?? DEFAULT_CLOSE_SCORE);
	const goalScore = rules.goalScore ?? DEFAULT_GOAL_SCORE;
	const best = ranked.length > 0 ? scoreOf(ranked[0]) : null;
	const ids = leaders.map(({ tableId }) => tableId);

	return {
		proposals: [...ranked, ...unranked],
		outcome: outcomeOf(ranked.length, leaders.length),
		winnerIds: leaders.length === 1 ? ids : [],
		leadingIds: leaders.length > 1 ? ids : [],
		goal: { score: goalScore, best, reached: best !== null && best >= goalScore - SCORE_EPSILON },
		minRatings,
	};
}

function outcomeOf(ranked: number, leaders: number): string {
	if (ranked === 0) return CONSENSUS_OUTCOME.unranked;
	if (leaders === 0) return CONSENSUS_OUTCOME.none;

	return leaders === 1 ? CONSENSUS_OUTCOME.winner : CONSENSUS_OUTCOME.leading;
}
