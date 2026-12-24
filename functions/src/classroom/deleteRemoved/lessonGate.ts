import type { DocumentReference, Firestore, Transaction } from 'firebase-admin/firestore';
import { Collections, isClassLesson, isHomeId, isLessonRemovable } from '@freedi/shared-types';
import type { Statement } from '@freedi/shared-types';
import { ClassroomError } from '../classroomErrors';
import { assertGameNotUnderWay, readGameOf, writeGameStatus } from '../needs/engine/gameOfLesson';

/**
 * Who may delete a lesson for good, and the mark that says it is being deleted.
 *
 * The checks rest on what only the server writes: `creatorId` (the rules protect it),
 * `classLesson` (written by classStartLesson), and a lesson that sits under a home. A main-app
 * question with a forged `lessonPlan` has none of these. Since Trello nByIxR1y the rules also
 * keep the `creator` map, the status, `lessonRemovedAt` and `lessonDeletingAt` of a lesson from
 * every client; `lessonDeletingAt` still only ever adds refusals.
 *
 * A FORCED delete (docs/ia/join-class-remove-lessons.md 12) asks only two things: that this is a
 * lesson, and that the actor is its `creatorId`. It also takes an old lesson (no `classLesson`,
 * top level). A creator's own main-app question dressed as one passes too, which gives nothing
 * new: the rules already let a creator delete their own question.
 */

const TOP_LEVEL = 'top';

/** Records the rules keep even from the question's creator (statements `allow delete`). */
const KEPT_RECORDS = ['agreementBallot', 'researchValidity'] as const;

/** An old lesson: top level, no plan link, and not a question whose records must stay. */
function isOldLesson(main: Statement): boolean {
	return main.parentId === TOP_LEVEL && !KEPT_RECORDS.some((field) => field in main);
}

/** What a forced delete asks of a lesson: a real one, made by the actor. Its state does not matter. */
export function assertForceDeletableLesson(main: Statement, actorUid: string): void {
	if (!isClassLesson(main) || !(isHomeId(main.parentId) || isOldLesson(main))) {
		throw new ClassroomError('failed-precondition', 'This is not a lesson', 'not-deletable');
	}
	if (main.creatorId !== actorUid) {
		throw new ClassroomError('permission-denied', 'Only the lesson’s creator can delete it');
	}
}

/** Refuses anyone and anything that may not be deleted for good. Throws a ClassroomError. */
export function assertDeletableLesson(main: Statement, actorUid: string): void {
	if (!isClassLesson(main) || !main.statementSettings?.classLesson || !isHomeId(main.parentId)) {
		// An old lesson (no plan link) and anything that only looks like a lesson end up here.
		throw new ClassroomError(
			'failed-precondition',
			'This lesson cannot be deleted for good',
			'not-deletable',
		);
	}
	// Co-teachers may remove and restore; only who made the lesson may delete it.
	if (main.creatorId !== actorUid) {
		throw new ClassroomError('permission-denied', 'Only the lesson’s creator can delete it');
	}
	if (typeof main.statementSettings.lessonRemovedAt !== 'number') {
		throw new ClassroomError('failed-precondition', 'The lesson is not removed', 'not-removed');
	}
	if (!isLessonRemovable(main.statementSettings.lessonPlan)) {
		throw new ClassroomError(
			'failed-precondition',
			'A lesson that is running cannot be deleted',
			'lesson-running',
		);
	}
}

/** The refusal of every move that could restore or restart a lesson that is being deleted. */
export function assertNotBeingDeleted(main: Statement): void {
	if (typeof main.statementSettings?.lessonDeletingAt === 'number') {
		throw new ClassroomError('failed-precondition', 'The lesson is being deleted', 'being-deleted');
	}
}

/**
 * A lesson being copied, read again inside the copy's own transaction: a permanent delete that
 * began after the first check is seen here, so no copy is made of a lesson half gone.
 */
export async function assertSourceStands(tx: Transaction, ref: DocumentReference): Promise<void> {
	const snap = await tx.get(ref);
	if (!snap.exists) throw new ClassroomError('not-found', 'Lesson not found');
	assertNotBeingDeleted(snap.data() as Statement);
}

/**
 * Checks everything and, in the same transaction, marks the lesson as being deleted, before
 * any document goes. Returns the lesson, or null when it is already gone. A retry finds the
 * mark set and passes, so a delete that stopped half-way is finished by the creator.
 */
export async function beginLessonDelete(
	firestore: Firestore,
	actorUid: string,
	mainId: string,
	force = false,
	now: () => number = Date.now,
): Promise<Statement | null> {
	const ref = firestore.collection(Collections.statements).doc(mainId);

	return firestore.runTransaction(async (tx) => {
		const snap = await tx.get(ref);
		if (!snap.exists) return null;
		const main = snap.data() as Statement;
		if (force) {
			assertForceDeletableLesson(main, actorUid);
			// Ended and archived with the mark: students stop writing while it goes, and a delete that
			// stopped half-way is waiting in the archive, to be finished from there.
			const at = now();
			const game = await readGameOf(firestore, tx, main);
			if (game) writeGameStatus(firestore, tx, game, 'ended', at);
			tx.update(ref, {
				'statementSettings.lessonDeletingAt': main.statementSettings?.lessonDeletingAt ?? at,
				'statementSettings.lessonRemovedAt': main.statementSettings?.lessonRemovedAt ?? at,
				'statementSettings.lessonPlan.status': 'ended',
			});

			return main;
		}
		assertDeletableLesson(main, actorUid);
		await assertGameNotUnderWay(firestore, tx, main);
		if (typeof main.statementSettings?.lessonDeletingAt !== 'number') {
			tx.update(ref, { 'statementSettings.lessonDeletingAt': now() });
		}

		return main;
	});
}
