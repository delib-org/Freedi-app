import type { ClassGame, ClassPlan } from '@freedi/shared-types';
import type { ClassLessonEntry } from './joinSubscriptions';
import { isRemoved } from './planTree';

/**
 * What "הוסרו" lists (docs/ia/join-class-remove-lessons.md 4, 8): removed plans, removed games
 * of plans still on the lists, and every removed lesson (also one of a removed plan: it has to
 * be deleted before its plan can be). A removed plan hides its games and its lessons that are
 * not removed (they are reached through the plan). Most recently removed first inside each
 * group.
 */

export interface RemovedPlan {
	planId: string;
	title: string;
	removedAt: number;
	/** The delete began and did not finish (ms). */
	deletingAt?: number;
}

export interface RemovedGame {
	planId: string;
	gameId: string;
	title: string;
	planTitle: string;
	removedAt: number;
	deletingAt?: number;
}

export interface RemovedLesson {
	entry: ClassLessonEntry;
	planTitle: string;
	gameTitle: string;
	removedAt: number;
}

export interface RemovedItems {
	plans: RemovedPlan[];
	games: RemovedGame[];
	lessons: RemovedLesson[];
}

const newestRemovedFirst = (a: { removedAt: number }, b: { removedAt: number }): number =>
	b.removedAt - a.removedAt;

export function buildRemoved(
	entries: readonly ClassLessonEntry[],
	planDocs: readonly ClassPlan[],
	gamesByPlan: ReadonlyMap<string, readonly ClassGame[]>,
): RemovedItems {
	const removedPlanIds = new Set(planDocs.filter(isRemoved).map((p) => p.planId));
	const planTitles = new Map(planDocs.map((p) => [p.planId, p.title]));
	const gameTitles = new Map<string, string>();
	for (const games of gamesByPlan.values())
		for (const g of games) gameTitles.set(g.gameId, g.title);

	const plans = planDocs.filter(isRemoved).map((p) => ({
		planId: p.planId,
		title: p.title,
		removedAt: p.removedAt ?? 0,
		...(typeof p.deletingAt === 'number' ? { deletingAt: p.deletingAt } : {}),
	}));

	const games: RemovedGame[] = [];
	for (const [planId, list] of gamesByPlan) {
		if (removedPlanIds.has(planId)) continue;
		for (const g of list.filter(isRemoved)) {
			games.push({
				planId,
				gameId: g.gameId,
				title: g.title,
				planTitle: planTitles.get(planId) ?? '',
				removedAt: g.removedAt ?? 0,
				...(typeof g.deletingAt === 'number' ? { deletingAt: g.deletingAt } : {}),
			});
		}
	}

	const lessons = entries
		// A removed lesson is listed even when its plan is removed too: it has to be deleted here
		// before the plan can be (docs/ia/join-class-remove-lessons.md 11).
		.filter((e) => isRemoved(e))
		.map((entry) => ({
			entry,
			planTitle: planTitles.get(entry.link.planId) ?? entry.title,
			gameTitle: gameTitles.get(entry.link.gameId) ?? entry.title,
			removedAt: entry.removedAt ?? 0,
		}));

	return {
		plans: plans.sort(newestRemovedFirst),
		games: games.sort(newestRemovedFirst),
		lessons: lessons.sort(newestRemovedFirst),
	};
}

/** What "תכנון משחק" keeps in its archive: plans and activities. */
export function removedPlanning(items: RemovedItems): RemovedItems {
	return { ...items, lessons: [] };
}

/** What "משחקים" keeps in its archive: games (the classes are added by the page). */
export function removedPlayed(items: RemovedItems): RemovedItems {
	return { ...items, plans: [], games: [] };
}

/** How many items "הוסרו" holds (its count, and whether it shows at all). */
export function removedCount(items: RemovedItems): number {
	return items.plans.length + items.games.length + items.lessons.length;
}
