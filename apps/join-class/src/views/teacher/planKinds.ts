import { CLASS_GAME_KIND } from '@freedi/shared-types';
import type { ClassGameSnapshot } from '@freedi/shared-types';
import { emptySnapshot } from '@/lib/classroom/gameSnapshotEdit';
import { needsSnapshot } from '@/lib/classroom/needsSnapshotEdit';

/**
 * The kinds of game a teacher can plan, and which parts of the editor each one shows
 * (docs/ia/join-class-game-planning.md 2.4). One editor, one route: a kind is a list of parts
 * taken from one set. Kind B (roles and a budget) is not built, so it is not offered.
 */

export const PLAN_KIND = { classic: 'classic', needs: 'needs' } as const;
export type PlanKind = (typeof PLAN_KIND)[keyof typeof PLAN_KIND];

/** Every part the editor can draw, in the order it draws them. */
export const PART_IDS = ['question', 'sides', 'rules', 'steps', 'talk', 'look'] as const;
export type PartId = (typeof PART_IDS)[number];

const PARTS_OF_KIND: Record<PlanKind, readonly PartId[]> = {
	classic: ['question', 'sides', 'talk', 'look'],
	needs: ['question', 'sides', 'rules', 'steps', 'look'],
};

/** The kinds offered at creation, in the order they are shown. */
export const OFFERED_KINDS: readonly PlanKind[] = [PLAN_KIND.needs, PLAN_KIND.classic];

/** The kind of an activity: today's game when the snapshot names none. */
export function kindOf(snapshot: Pick<ClassGameSnapshot, 'settings'> | undefined): PlanKind {
	return snapshot?.settings?.classGameKind === CLASS_GAME_KIND.needs
		? PLAN_KIND.needs
		: PLAN_KIND.classic;
}

/** The parts of the editor for a kind, in order. */
export function partsOfKind(kind: PlanKind): readonly PartId[] {
	return PARTS_OF_KIND[kind];
}

/** The snapshot a new activity of this kind starts with. */
export function newSnapshotOf(kind: PlanKind, language?: string): ClassGameSnapshot {
	return kind === PLAN_KIND.needs ? needsSnapshot(language) : emptySnapshot(language);
}

/** Whether the kind plays on the server's clock with a planned list of steps. */
export function hasSteps(kind: PlanKind): boolean {
	return kind === PLAN_KIND.needs;
}
