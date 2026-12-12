/**
 * When evaluations and suggestions came in, as counts only.
 *
 * A timestamp per evaluation would undo the random order of the anonymized
 * rows: votes cast seconds apart are one person's ballot. A count per fixed
 * hour is not enough either, because in most quiet hours one person is active
 * and the hour then lists that person's ballot. So consecutive hours are joined
 * until at least k different people voted in the period, which keeps every
 * count exact and leaves nothing to withhold piecemeal.
 *
 * A question like "how many before and after the meeting" needs an exact
 * boundary, so the caller may name ONE moment (`splitAt`); each series then
 * also carries its two totals around it. One split shows no sequence, and no
 * vote values are attached to it.
 */

import type { Statement } from '@freedi/shared-types';
import type { ActivityOverTime, EvaluationPeriod, SuggestionHour } from './types';

const HOUR_MS = 60 * 60 * 1000;
/** `splitAt` must sit on this grid: repeated exports cannot home in on one vote. */
export const SPLIT_GRID_MS = 30 * 60 * 1000;

/** When one person first cast one evaluation. Never leaves the server. */
export interface CastVote {
	evaluatorId: string;
	statementId: string;
	castAt: number;
}

function hourOf(time: number): number {
	return Math.floor(time / HOUR_MS) * HOUR_MS;
}

function toPeriod(fromHour: number, lastHour: number, evaluations: number): EvaluationPeriod {
	return {
		from: new Date(fromHour).toISOString(),
		to: new Date(lastHour + HOUR_MS).toISOString(),
		evaluations,
	};
}

/**
 * Votes counted per period of whole hours (UTC), each with at least `k`
 * different voters. Empty when fewer than `k` people voted in total.
 */
export function buildEvaluationPeriods(votes: CastVote[], k: number): EvaluationPeriod[] {
	const sorted = [...votes].sort((a, b) => a.castAt - b.castAt);
	const periods: { from: number; last: number; evaluations: number }[] = [];
	let voters = new Set<string>();
	let open: { from: number; last: number; evaluations: number } | undefined;

	for (const vote of sorted) {
		const hour = hourOf(vote.castAt);
		// A period closes only between hours, once it holds enough people.
		if (open && hour !== open.last && voters.size >= k) {
			periods.push(open);
			open = undefined;
			voters = new Set();
		}
		open = open ?? { from: hour, last: hour, evaluations: 0 };
		open.last = hour;
		open.evaluations++;
		voters.add(vote.evaluatorId);
	}

	if (open && voters.size >= k) {
		periods.push(open);
	} else if (open && periods.length > 0) {
		const previous = periods[periods.length - 1];
		previous.last = open.last;
		previous.evaluations += open.evaluations;
	}

	return periods.map(({ from, last, evaluations }) => toPeriod(from, last, evaluations));
}

/** Participant suggestions per hour. Their exact `createdAt` is exported anyway. */
function buildSuggestionHours(suggestions: Statement[]): SuggestionHour[] {
	const counts = new Map<number, number>();
	for (const { createdAt } of suggestions) {
		const hour = hourOf(createdAt);
		counts.set(hour, (counts.get(hour) ?? 0) + 1);
	}

	return [...counts.entries()]
		.sort(([a], [b]) => a - b)
		.map(([hour, count]) => ({ hour: new Date(hour).toISOString(), suggestions: count }));
}

export interface ActivityInput {
	votes: CastVote[];
	/** Participant suggestions of a question; omit for a single option. */
	suggestions?: Statement[];
	k: number;
	splitAt?: number;
}

export function buildActivityOverTime(input: ActivityInput): ActivityOverTime {
	const { votes, k, splitAt } = input;
	// Very old statements may lack createdAt: they are counted apart, not guessed.
	const suggestions = input.suggestions?.filter((s) => Number.isFinite(s.createdAt));
	const undated = (input.suggestions?.length ?? 0) - (suggestions?.length ?? 0);
	const evaluationPeriods = buildEvaluationPeriods(votes, k);
	const activity: ActivityOverTime = {
		totalEvaluations: votes.length,
		evaluationPeriods,
		periodsWithheld: votes.length > 0 && evaluationPeriods.length === 0,
		...(suggestions ? { suggestionsByHour: buildSuggestionHours(suggestions) } : {}),
		...(undated > 0 ? { suggestionsWithoutTime: undated } : {}),
	};
	if (splitAt === undefined) return activity;

	const evaluationsBefore = votes.filter((vote) => vote.castAt < splitAt).length;
	const suggestionsBefore = suggestions?.filter((s) => s.createdAt < splitAt).length;

	return {
		...activity,
		split: {
			at: new Date(splitAt).toISOString(),
			evaluationsBefore,
			evaluationsAfter: votes.length - evaluationsBefore,
			...(suggestions && suggestionsBefore !== undefined
				? { suggestionsBefore, suggestionsAfter: suggestions.length - suggestionsBefore }
				: {}),
		},
	};
}
