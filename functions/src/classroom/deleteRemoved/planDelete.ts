import type { DocumentReference, Firestore, Transaction } from 'firebase-admin/firestore';
import { Collections, isClassLesson } from '@freedi/shared-types';
import type { ClassGame, ClassPlan, Statement } from '@freedi/shared-types';
import { getStorage } from 'firebase-admin/storage';
import { logError } from '../../utils/errorHandling';
import { ClassroomError } from '../classroomErrors';
import { gameRef, planRef } from '../classPlanAccess';
import { deleteRefs, deleteSubcollections } from './deleteDocs';

/**
 * Permanent delete of a removed plan or game (docs/ia/join-class-remove-lessons.md 11): only the
 * owner, only when it is already removed, and only when no lesson still belongs to it (a lesson
 * with student work would be lost unseen, and the plan row would come back from its lessons).
 * An old lesson is its own plan (`classPlans/{lessonId}`): while that lesson exists the plan stays.
 *
 * The checks and the `deletingAt` mark happen in one transaction, before anything goes, so a
 * lesson cannot start from the plan or game meanwhile (classStartLesson reads the mark in its
 * own transaction). A plan takes its games, their intro blocks and every other subcollection
 * with it. The plan or game document goes last, so a repeat after a stop finds it and finishes.
 */

type Owned = Pick<ClassPlan | ClassGame, 'ownerUid' | 'removedAt'>;

function assertOwnerAndRemoved(item: Owned, actorUid: string, what: string): void {
	if (item.ownerUid !== actorUid) {
		throw new ClassroomError('permission-denied', `That ${what} is not yours`);
	}
	if (typeof item.removedAt !== 'number') {
		throw new ClassroomError('failed-precondition', `The ${what} is not removed`, 'not-removed');
	}
}

function refuseLessons(what: string): never {
	throw new ClassroomError(
		'failed-precondition',
		`Delete the ${what}'s lessons first`,
		'has-lessons',
	);
}

/** Refuses while any lesson names the plan or game, or an old lesson IS the plan or game. */
async function assertNoLessons(
	firestore: Firestore,
	tx: Transaction,
	field: 'planId' | 'gameId',
	id: string,
	what: string,
): Promise<void> {
	const named = await tx.get(
		firestore
			.collection(Collections.statements)
			.where(`statementSettings.classLesson.${field}`, '==', id)
			.limit(1),
	);
	if (!named.empty) refuseLessons(what);
	const own = await tx.get(firestore.collection(Collections.statements).doc(id));
	if (own.exists && isClassLesson(own.data() as Statement)) refuseLessons(what);
}

/** Checks, then marks `deletingAt`; false when the document is already gone. */
async function begin(
	firestore: Firestore,
	ref: DocumentReference,
	field: 'planId' | 'gameId',
	id: string,
	actorUid: string,
	what: string,
	now: () => number,
	check?: (item: ClassPlan | ClassGame) => void,
): Promise<boolean> {
	return firestore.runTransaction(async (tx) => {
		const snap = await tx.get(ref);
		if (!snap.exists) return false;
		const item = snap.data() as ClassPlan | ClassGame;
		check?.(item);
		assertOwnerAndRemoved(item, actorUid, what);
		await assertNoLessons(firestore, tx, field, id, what);
		if (typeof item.deletingAt !== 'number') tx.update(ref, { deletingAt: now() });

		return true;
	});
}

/**
 * Start of a forced plan delete: checks the owner and that every lesson of the plan was made by
 * them, then archives and marks the plan, all in one transaction. Returns the lessons to delete.
 * One lesson of another teacher refuses the whole call: nobody's student work goes unasked.
 */
export async function beginForcedPlanDelete(
	firestore: Firestore,
	actorUid: string,
	planId: string,
	now: () => number = Date.now,
): Promise<string[]> {
	const ref = planRef(firestore, planId);
	const statements = firestore.collection(Collections.statements);

	return firestore.runTransaction(async (tx) => {
		const snap = await tx.get(ref);
		if (!snap.exists) return [];
		const plan = snap.data() as ClassPlan;
		if (plan.ownerUid !== actorUid) {
			throw new ClassroomError('permission-denied', 'That lesson plan is not yours');
		}
		const named = await tx.get(
			statements.where('statementSettings.classLesson.planId', '==', planId),
		);
		const lessons = named.docs.map((d) => d.data() as Statement);
		// An old lesson is its own plan: the statement with the plan's id.
		const own = await tx.get(statements.doc(planId));
		if (own.exists && isClassLesson(own.data() as Statement)) lessons.push(own.data() as Statement);
		if (lessons.some((lesson) => lesson.creatorId !== actorUid)) {
			throw new ClassroomError(
				'failed-precondition',
				'Another teacher has a lesson from this plan',
				'others-lessons',
			);
		}
		const at = now();
		tx.update(ref, { removedAt: plan.removedAt ?? at, deletingAt: plan.deletingAt ?? at });

		return [...new Set(lessons.map((lesson) => lesson.statementId))];
	});
}

/** The slice of a Storage bucket the delete uses. */
export interface PrefixBucket {
	deleteFiles: (options: { prefix: string }) => Promise<unknown>;
}

/**
 * Every Storage file under `classPlans/{planId}/` (the AI cover pictures, also one saved by a
 * painting that was still running). Best effort: a storage failure is logged and never fails the delete.
 */
async function deletePlanFiles(
	planId: string,
	actorUid: string,
	bucketOf: () => PrefixBucket,
): Promise<void> {
	try {
		await bucketOf().deleteFiles({ prefix: `classPlans/${planId}/` });
	} catch (error) {
		logError(error, {
			operation: 'classroom.deletePlan.coverFiles',
			userId: actorUid,
			metadata: { planId },
		});
	}
}

export async function deletePlan(
	firestore: Firestore,
	actorUid: string,
	planId: string,
	now: () => number = Date.now,
	bucketOf: () => PrefixBucket = () => getStorage().bucket(),
): Promise<void> {
	const ref = planRef(firestore, planId);
	if (!(await begin(firestore, ref, 'planId', planId, actorUid, 'lesson plan', now))) return;
	await deleteSubcollections(firestore, ref);
	await deleteRefs(firestore, [ref]);
	await deletePlanFiles(planId, actorUid, bucketOf);
}

export async function deleteGame(
	firestore: Firestore,
	actorUid: string,
	planId: string,
	gameId: string,
	now: () => number = Date.now,
): Promise<void> {
	const ref = gameRef(firestore, planId, gameId);
	const underPlan = (item: ClassPlan | ClassGame): void => {
		if ((item as ClassGame).planId !== planId) {
			throw new ClassroomError('permission-denied', 'That game is not yours');
		}
	};
	if (!(await begin(firestore, ref, 'gameId', gameId, actorUid, 'game', now, underPlan))) return;
	await deleteSubcollections(firestore, ref);
	await deleteRefs(firestore, [ref]);
}
