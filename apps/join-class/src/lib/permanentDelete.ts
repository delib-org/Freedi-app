import { CLASS_DELETE_REFUSALS } from '@freedi/shared-types';
import { classDeleteRemoved } from './classroom/api';
import { refusalReason } from './classroom/turnMoment';
import type { ClassLessonEntry } from './joinSubscriptions';
import type { RemovalTarget } from './removalTargets';

/**
 * Deleting for good what the teacher already removed (docs/ia/join-class-remove-lessons.md 11).
 * Only the removed list offers it. The rules are the server's; the client only works out, from
 * the lessons it already holds, whether a plan or game can be offered at all.
 */

/** Deletes one removed item. Throws when the callable refuses or fails. */
export async function deleteForGood(target: RemovalTarget): Promise<void> {
	switch (target.kind) {
		case 'plan':
			await classDeleteRemoved({ kind: 'plan', planId: target.planId });

			return;
		case 'game':
			await classDeleteRemoved({ kind: 'game', planId: target.planId, gameId: target.gameId });

			return;
		default:
			await classDeleteRemoved({ kind: 'lesson', mainId: target.mainId });
	}
}

/**
 * How many lessons still belong to a plan or game, removed or not. A plan or game with any
 * cannot be deleted; a lesson has none.
 */
export function lessonsLeftOf(target: RemovalTarget, entries: readonly ClassLessonEntry[]): number {
	switch (target.kind) {
		case 'plan':
			return entries.filter((e) => e.link.planId === target.planId).length;
		case 'game':
			return entries.filter((e) => e.link.gameId === target.gameId).length;
		default:
			return 0;
	}
}

/** Why the server said no, when it said so on purpose. */
export type DeleteRefusal = 'has-lessons' | 'lesson-running' | 'not-removed';

export function deleteRefusalOf(error: unknown): DeleteRefusal | null {
	const reason = refusalReason(error);
	const known: readonly string[] = Object.values(CLASS_DELETE_REFUSALS);

	return reason !== null && known.includes(reason) ? (reason as DeleteRefusal) : null;
}
