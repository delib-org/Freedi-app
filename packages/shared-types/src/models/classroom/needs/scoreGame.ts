import { DEFAULT_DEALT_COUNT } from './dealing';
import { RESULTS_BASIS } from './needsGameModel';
import type { NeedsResults } from './needsGameModel';
import {
	MIN_JUDGMENTS,
	PICK_POINTS,
	SCORE_EPSILON,
	compareDesc,
	coverScore,
	needPoints,
	shareOf,
	tallyJudgments,
} from './scoring';
import type { PointsChoice, ScoredComparison, ScoredFinal, Tally } from './scoring';

/**
 * Needs game: the whole result of a game from what the class did (architecture 5.3-5.5).
 * The winner is the students' choice (smoothed); the goal is the AI coverage of the best
 * proposal (brief D25). Written on entering step 9, removed when the teacher moves back
 * to step 8, recomputed on re-entry. Pure; `now` is a parameter.
 */

export interface ScoreGameInput {
	/** The class's needs as they stand. */
	needIds: readonly string[];
	needsVersion: number;
	choices: readonly PointsChoice[];
	/** Final, not hidden proposals. */
	finals: readonly ScoredFinal[];
	comparisons: readonly ScoredComparison[];
	pickPoints?: readonly number[];
	goalShare: number;
	dealtCount?: number;
	now: number;
}

export interface ProposalScore {
	key: string;
	tableId: string;
	score: number;
	cover: number;
	/** Sum of W over the needs: how many placements it won. */
	won: number;
}

/** Everything `scoreGame` worked out, for the stage and for tests. */
export interface ScoredGame {
	results: NeedsResults;
	points: Record<string, number>;
	scores: ProposalScore[];
	tally: Tally;
}

function sortedDesc<T>(items: T[], ...criteria: ((item: T) => number)[]): T[] {
	return [...items].sort((a, b) => {
		for (const by of criteria) {
			const diff = compareDesc(by(a), by(b));
			if (diff !== 0) return diff;
		}

		return 0;
	});
}

/** 1 + how many sort strictly before it (`compareDesc` < 0): shared places for ties (1, 1, 3). */
function placeOf(item: ProposalScore, all: readonly ProposalScore[]): number {
	const better = all.filter(
		(other) =>
			compareDesc(other.score, item.score) < 0 ||
			(compareDesc(other.score, item.score) === 0 &&
				(compareDesc(other.won, item.won) < 0 ||
					(compareDesc(other.won, item.won) === 0 && compareDesc(other.cover, item.cover) < 0))),
	);

	return better.length + 1;
}

/** The score of a proposal: sum of points(n) * share(p, n) over all needs, divided by the total. */
function proposalScores(
	input: ScoreGameInput,
	points: Record<string, number>,
	total: number,
	tally: Tally,
	coverOf: (final: ScoredFinal) => number,
): ProposalScore[] {
	const groups = input.finals.length;
	const dealt = Math.max(1, Math.min(input.dealtCount ?? DEFAULT_DEALT_COUNT, groups - 1));

	return input.finals.map((final) => {
		let sum = 0;
		let won = 0;
		for (const needId of input.needIds) {
			sum += points[needId] * shareOf(tally, final.key, needId, 1 / dealt);
			won += tally.pairs.get(final.key)?.get(needId)?.won ?? 0;
		}

		return {
			key: final.key,
			tableId: final.tableId,
			score: total > 0 ? sum / total : 0,
			cover: coverOf(final),
			won,
		};
	});
}

/** 5.4: per need, the proposal with the highest share among those judged enough times. */
function championsOf(
	input: ScoreGameInput,
	tally: Tally,
	scores: readonly ProposalScore[],
): Record<string, string[]> {
	const champions: Record<string, string[]> = {};
	for (const needId of input.needIds) {
		const judged = input.finals
			.map((final) => ({ final, pair: tally.pairs.get(final.key)?.get(needId) }))
			.filter((entry) => (entry.pair?.appeared ?? 0) >= MIN_JUDGMENTS);
		if (judged.length === 0) continue;
		const scoreOf = (key: string): number => scores.find((s) => s.key === key)?.score ?? 0;
		const shareFor = (key: string): number => shareOf(tally, key, needId, 0);
		const best = sortedDesc(
			judged,
			(e) => shareFor(e.final.key),
			(e) => e.pair?.won ?? 0,
			(e) => scoreOf(e.final.key),
		);
		const top = best[0];
		champions[needId] = best
			.filter(
				(e) =>
					compareDesc(shareFor(e.final.key), shareFor(top.final.key)) === 0 &&
					compareDesc(e.pair?.won ?? 0, top.pair?.won ?? 0) === 0 &&
					compareDesc(scoreOf(e.final.key), scoreOf(top.final.key)) === 0,
			)
			.map((e) => e.final.tableId);
	}

	return champions;
}

/** P8: the need that the fewest final proposals answer; ties by more points, then the earlier need. */
export function talkNeedOf(
	needIds: readonly string[],
	points: Record<string, number>,
	finals: readonly ScoredFinal[],
): string | undefined {
	const answered = (needId: string): number =>
		finals.filter((f) => (f.coverage[needId] ?? 0) > 0).length;
	const ranked = needIds
		.map((needId, index) => ({ needId, index, count: answered(needId) }))
		.sort((a, b) => a.count - b.count || points[b.needId] - points[a.needId] || a.index - b.index);

	return ranked[0]?.needId;
}

export function scoreGame(input: ScoreGameInput): ScoredGame {
	const need = needPoints(
		input.needIds,
		input.choices,
		input.needsVersion,
		input.pickPoints ?? PICK_POINTS,
	);
	const tally = tallyJudgments(input.finals, input.comparisons, input.needIds, input.needsVersion);
	const scores = proposalScores(input, need.points, need.total, tally, (f) =>
		coverScore(need, f.coverage),
	);
	const byTable = [...scores].sort((a, b) =>
		a.tableId < b.tableId ? -1 : a.tableId > b.tableId ? 1 : 0,
	);
	const order = sortedDesc(
		byTable,
		(s) => s.score,
		(s) => s.won,
		(s) => s.cover,
	).map((s) => ({ tableId: s.tableId, place: placeOf(s, scores), score: s.score, cover: s.cover }));
	const basis = tally.placements > 0 ? RESULTS_BASIS.comparison : RESULTS_BASIS.none;
	const best = scores.reduce((max, s) => Math.max(max, s.cover), 0);
	const talkNeedId = talkNeedOf(input.needIds, need.points, input.finals);
	const results: NeedsResults = {
		basis,
		order,
		winnerIds:
			basis === RESULTS_BASIS.comparison
				? order.filter((o) => o.place === 1).map((o) => o.tableId)
				: [],
		champions: championsOf(input, tally, scores),
		goal: { share: input.goalShare, best, reached: best >= input.goalShare - SCORE_EPSILON },
		...(talkNeedId ? { talkNeedId } : {}),
		computedAt: input.now,
		needsVersion: input.needsVersion,
	};

	return { results, points: need.points, scores, tally };
}
