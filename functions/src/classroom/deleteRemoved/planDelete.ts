import type { Firestore } from 'firebase-admin/firestore';
import { Collections } from '@freedi/shared-types';
import type { ClassGame, ClassPlan } from '@freedi/shared-types';
import { ClassroomError } from '../classroomErrors';
import { gameRef, planRef } from '../classPlanAccess';
import { deleteRefs, deleteSubcollections } from './deleteDocs';

/**
 * Permanent delete of a removed plan or game (docs/ia/join-class-remove-lessons.md 11): only the
 * owner, only when it is already removed, and only when no lesson still belongs to it (a lesson
 * with student work would be lost unseen, and the plan row would come back from its lessons).
 * A plan takes its games, their intro blocks and every other subcollection with it. The plan or
 * game document goes last, so a delete that stopped half-way is found and finished by a repeat.
 */

/** True when at least one lesson still points at the plan (or at one game of it). */
async function hasLessons(
	firestore: Firestore,
	field: 'planId' | 'gameId',
	id: string,
): Promise<boolean> {
	const snap = await firestore
		.collection(Collections.statements)
		.where(`statementSettings.classLesson.${field}`, '==', id)
		.limit(1)
		.get();

	return !snap.empty;
}

function assertOwnerAndRemoved(
	item: Pick<ClassPlan | ClassGame, 'ownerUid' | 'removedAt'>,
	actorUid: string,
	what: string,
): void {
	if (item.ownerUid !== actorUid) {
		throw new ClassroomError('permission-denied', `That ${what} is not yours`);
	}
	if (typeof item.removedAt !== 'number') {
		throw new ClassroomError('failed-precondition', `The ${what} is not removed`, 'not-removed');
	}
}

function assertNoLessons(found: boolean, what: string): void {
	if (found) {
		throw new ClassroomError(
			'failed-precondition',
			`Delete the ${what}'s lessons first`,
			'has-lessons',
		);
	}
}

export async function deletePlan(
	firestore: Firestore,
	actorUid: string,
	planId: string,
): Promise<void> {
	const ref = planRef(firestore, planId);
	const snap = await ref.get();
	if (!snap.exists) return;
	assertOwnerAndRemoved(snap.data() as ClassPlan, actorUid, 'lesson plan');
	assertNoLessons(await hasLessons(firestore, 'planId', planId), 'lesson plan');
	await deleteSubcollections(firestore, ref);
	await deleteRefs(firestore, [ref]);
}

export async function deleteGame(
	firestore: Firestore,
	actorUid: string,
	planId: string,
	gameId: string,
): Promise<void> {
	const ref = gameRef(firestore, planId, gameId);
	const snap = await ref.get();
	if (!snap.exists) return;
	const game = snap.data() as ClassGame;
	if (game.planId !== planId)
		throw new ClassroomError('permission-denied', 'That game is not yours');
	assertOwnerAndRemoved(game, actorUid, 'game');
	assertNoLessons(await hasLessons(firestore, 'gameId', gameId), 'game');
	await deleteSubcollections(firestore, ref);
	await deleteRefs(firestore, [ref]);
}
