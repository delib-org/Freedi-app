import m from 'mithril';
import type { ClassGame } from '@freedi/shared-types';
import { activeGames, loadGames } from '@/lib/classPlans';
import type { PlanRow } from '@/lib/planTree';
import { captureException } from '@/lib/sentry';
import { getUserState } from '@/lib/user';

/**
 * Games per plan for the lists that show plans (the home's picker, "תכנון משחק"): read once per
 * plan change, because the plan doc's `lastUpdate` moves when a game is added or edited. A plan's
 * count and games are known a moment after its row, so a row draws without them first.
 */

interface Known {
	stamp: number;
	count: number | null | undefined;
	games?: ClassGame[];
}

const known = new Map<string, Known>();
/** A stamp no plan doc has, so a failed read is tried again on the next update. */
const FAILED_STAMP = -1;

/** Reads the games of every plan whose doc changed since the last read. */
export function refreshCounts(rows: readonly PlanRow[]): void {
	const uid = getUserState().user?.uid;
	if (!uid) return;
	for (const row of rows) {
		if (!row.doc) continue;
		const stamp = row.doc.lastUpdate;
		if (known.get(row.planId)?.stamp === stamp) continue;
		const before = known.get(row.planId);
		known.set(row.planId, { stamp, count: before?.count, games: before?.games });
		loadGames(row.planId, uid)
			.then((games) => {
				known.set(row.planId, { stamp, count: activeGames(games).length, games });
				m.redraw();
			})
			.catch((err: unknown) => {
				captureException(err, { operation: 'planGamesCache.countGames', planId: row.planId });
				// Known-but-failed: the picker still lists the plan (picking it reads again and
				// reports its own failure); the stale stamp makes the next library update retry.
				known.set(row.planId, { stamp: FAILED_STAMP, count: null });
				m.redraw();
			});
	}
}

/**
 * Editing a game does not move the plan doc's `lastUpdate`, so a screen that shows a game's
 * state (ready or not) reads again each time it opens; what was read stays on show meanwhile.
 */
export function invalidateGames(): void {
	for (const [planId, entry] of known) known.set(planId, { ...entry, stamp: FAILED_STAMP });
}

/** The games last read for a plan; undefined until the first read lands. */
export function gamesOfPlan(planId: string): ClassGame[] | undefined {
	return known.get(planId)?.games;
}

/** How many games a plan has: undefined while unread, null when the read failed. */
export function countOfPlan(planId: string): number | null | undefined {
	return known.get(planId)?.count;
}

/** Every plan's games read so far, for the archive's list. */
export function removedGamesByPlan(): Map<string, readonly ClassGame[]> {
	const byPlan = new Map<string, readonly ClassGame[]>();
	for (const [planId, entry] of known) if (entry.games) byPlan.set(planId, entry.games);

	return byPlan;
}
