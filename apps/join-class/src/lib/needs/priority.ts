import type { ClassNeed } from '@freedi/shared-types';

/** Pure: the class's needs by how much they matter to it, from the points of the pick. */

/** The most important first; equal ones stay as they were. */
export const byPriority = (needs: readonly ClassNeed[]): ClassNeed[] =>
	[...needs].sort((a, b) => (b.points ?? 0) - (a.points ?? 0));

export interface NeedWeights {
	points: Record<string, number>;
	total: number;
	nobodyPicked: boolean;
}

/** What each need weighs. A class that skipped the pick has no points: every need weighs the same. */
export function weightsOf(needs: readonly ClassNeed[]): NeedWeights {
	const nobodyPicked = !needs.some(({ points = 0 }) => points > 0);
	const points = Object.fromEntries(
		needs.map(({ needId, points: own = 0 }) => [needId, nobodyPicked ? 1 : own]),
	);

	return {
		points,
		total: Object.values(points).reduce((sum, n) => sum + n, 0),
		nobodyPicked,
	};
}
