import { CLASS_DELETE_REFUSALS } from '@freedi/shared-types';
import { classDeleteRemoved } from './classroom/api';
import { refusalReason } from './classroom/turnMoment';
import type { ClassLessonEntry } from './joinSubscriptions';
import type { RemovalTarget } from './removalTargets';

/**
 * Deleting for good (docs/ia/join-class-remove-lessons.md 11, 12). A lesson goes in any state and
 * a plan goes with all its lessons (`force`), from the lists or from the archive; a game of a plan
 * only from the archive and only without lessons. The rules are the server's; the client only
 * works out, from the lessons it already holds, what can be offered.
 */

/** Deletes one item. Throws when the callable refuses or fails. */
export async function deleteForGood(target: RemovalTarget): Promise<void> {
	switch (target.kind) {
		case 'plan':
			await classDeleteRemoved({ kind: 'plan', planId: target.planId, force: true });

			return;
		case 'game':
			await classDeleteRemoved({ kind: 'game', planId: target.planId, gameId: target.gameId });

			return;
		default:
			await classDeleteRemoved({ kind: 'lesson', mainId: target.mainId, force: true });
	}
}

/**
 * How many lessons still belong to a plan or game, removed or not. A plan's go with it; a game
 * with any cannot be deleted; a lesson has none.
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
export type DeleteRefusal =
	| 'has-lessons'
	| 'lesson-running'
	| 'not-removed'
	| 'not-deletable'
	| 'others-lessons'
	| 'denied';

export function deleteRefusalOf(error: unknown): DeleteRefusal | null {
	if (isPermissionDenied(error)) return 'denied';
	const reason = refusalReason(error);
	const known: readonly string[] = Object.values(CLASS_DELETE_REFUSALS);

	return reason !== null && known.includes(reason) ? (reason as DeleteRefusal) : null;
}

/** The callable's own refusal: the Functions SDK prefixes the code ("functions/permission-denied"). */
function isPermissionDenied(error: unknown): boolean {
	return (
		typeof error === 'object' &&
		error !== null &&
		'code' in error &&
		['permission-denied', 'functions/permission-denied'].includes(
			(error as { code?: unknown }).code as string,
		)
	);
}

/**
 * Whether this teacher may delete the item for good. Plans and games are listed only for their
 * owner. A lesson, an old one too, is deleted only by who made it (`creatorId`).
 */
export function canDeleteForGood(
	target: RemovalTarget,
	entries: readonly ClassLessonEntry[],
	uid: string | undefined,
): boolean {
	if (target.kind !== 'lesson') return true;
	const entry = entries.find((e) => e.id === target.mainId);

	return !!entry && !!uid && entry.creatorId === uid;
}
