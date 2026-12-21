import { CLASS_GAME_KIND } from '@freedi/shared-types';
import type { ClassGameSnapshot } from '@freedi/shared-types';
import { emptySnapshot } from '@/lib/classroom/gameSnapshotEdit';
import { needsSnapshot } from '@/lib/classroom/needsSnapshotEdit';

/**
 * The kinds of game a teacher can plan (docs/ia/join-class-game-planning.md 2.4), and the parts of
 * the page that prepares today's game. The needs game is prepared in four steps of its own
 * (needsEditor/editorSteps.ts). Kind B (roles and a budget) is not built, so it is not offered.
 */

export const PLAN_KIND = { classic: 'classic', needs: 'needs' } as const;
export type PlanKind = (typeof PLAN_KIND)[keyof typeof PLAN_KIND];

/** The parts of the page that prepares today's game, in the order it draws them. */
export const PART_IDS = ['question', 'sides', 'talk', 'look'] as const;
export type PartId = (typeof PART_IDS)[number];

/** The kinds offered at creation, in the order they are shown. */
export const OFFERED_KINDS: readonly PlanKind[] = [PLAN_KIND.needs, PLAN_KIND.classic];

/** The kind of an activity: today's game when the snapshot names none. */
export function kindOf(snapshot: Pick<ClassGameSnapshot, 'settings'> | undefined): PlanKind {
	return snapshot?.settings?.classGameKind === CLASS_GAME_KIND.needs
		? PLAN_KIND.needs
		: PLAN_KIND.classic;
}

/** The snapshot a new activity of this kind starts with. */
export function newSnapshotOf(kind: PlanKind, language?: string): ClassGameSnapshot {
	return kind === PLAN_KIND.needs ? needsSnapshot(language) : emptySnapshot(language);
}
