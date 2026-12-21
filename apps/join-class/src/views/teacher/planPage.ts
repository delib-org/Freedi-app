/**
 * What `/t/plans/:planId` is (docs/ia/join-class-game-planning.md 5): never a page between a plan
 * and its editor. With one activity it is that editor; with several (today's game only) it lists
 * them to edit. An old game with no plan of its own has nothing to plan: it belongs to "משחקים".
 * Pure; decided once, when the page has read what it needs.
 */

export type PlanPage =
	| { kind: 'activities' }
	| { kind: 'editor'; gameId: string }
	| { kind: 'games' }
	| { kind: 'notYours' };

export interface PlanPageFacts {
	/** The plan is on the teacher's own list of plans. */
	ownsPlan: boolean;
	/** The teacher has a game that was played from it. */
	hasGames: boolean;
	/** The plan's activities that are not in the archive. */
	activityIds: readonly string[];
	/** "פעילות חדשה" was pressed: the page asks which. */
	addsActivity: boolean;
}

export function planPageOf(facts: PlanPageFacts): PlanPage {
	if (!facts.ownsPlan) return { kind: facts.hasGames ? 'games' : 'notYours' };
	const [first, ...others] = facts.activityIds;
	if (first && others.length === 0 && !facts.addsActivity) return { kind: 'editor', gameId: first };

	return { kind: 'activities' };
}
