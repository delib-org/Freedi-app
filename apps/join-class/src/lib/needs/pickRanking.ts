/**
 * Pure: a student's picks, the most important first. The rules of the Tables app's ranking
 * (apps/tables/src/logic/ranking.ts). All helpers return new arrays.
 */

/** A tap: takes a pick away, adds one, or, when the list is full, replaces the last one. */
export function toggleRank(ranked: readonly string[], id: string, max: number): string[] {
	if (ranked.includes(id)) return ranked.filter((other) => other !== id);

	return [...ranked.slice(0, max - 1), id];
}

/** 1-based place of a pick, or 0 when it is not picked. */
export const rankOf = (ranked: readonly string[], id: string): number => ranked.indexOf(id) + 1;

/** One place up. The first one, or one that is not picked, stays. */
export function raise(ranked: readonly string[], id: string): string[] {
	const from = ranked.indexOf(id);
	if (from <= 0) return [...ranked];
	const next = [...ranked];
	[next[from - 1], next[from]] = [next[from], next[from - 1]];

	return next;
}

/** The picks first, in their order, then the rest as they were. */
export function picksFirst<T extends { needId: string }>(
	needs: readonly T[],
	ranked: readonly string[],
): T[] {
	const picked = ranked.flatMap((id) => needs.find(({ needId }) => needId === id) ?? []);

	return [...picked, ...needs.filter(({ needId }) => !ranked.includes(needId))];
}
