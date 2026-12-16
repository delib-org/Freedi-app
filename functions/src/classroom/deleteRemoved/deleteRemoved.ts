import type { Firestore } from 'firebase-admin/firestore';
import { Collections, isClassLesson, isLessonRemovable } from '@freedi/shared-types';
import type {
	ClassDeleteRemovedRequest,
	ClassDeleteRemovedResponse,
	Statement,
} from '@freedi/shared-types';
import { isCreatorOf, requireId } from '../classroomAccess';
import { ClassroomError } from '../classroomErrors';
import { deleteGame, deletePlan } from './planDelete';
import { deleteLesson } from './lessonFootprint';

/**
 * `classDeleteRemoved`: permanent delete of something already on the removed list. The rules
 * live here, not in the client: an item that is not removed, a plan or game that still has
 * lessons, a lesson that is running, and anyone but the owner (plan, game) or the creator
 * (lesson) are all refused. A missing item means an earlier call already finished: answered as
 * deleted, so a retry after a lost reply is safe.
 */

async function deleteOneLesson(
	firestore: Firestore,
	actorUid: string,
	mainId: string,
): Promise<void> {
	const snap = await firestore.collection(Collections.statements).doc(mainId).get();
	if (!snap.exists) return;
	const main = snap.data() as Statement;
	if (!isClassLesson(main)) throw new ClassroomError('failed-precondition', 'This is not a lesson');
	// Co-teachers may remove and restore; only the one who made the lesson may delete it.
	if (!isCreatorOf(main, actorUid)) {
		throw new ClassroomError('permission-denied', 'Only the lesson’s creator can delete it');
	}
	if (typeof main.statementSettings?.lessonRemovedAt !== 'number') {
		throw new ClassroomError('failed-precondition', 'The lesson is not removed', 'not-removed');
	}
	if (!isLessonRemovable(main.statementSettings?.lessonPlan)) {
		throw new ClassroomError(
			'failed-precondition',
			'A lesson that is running cannot be deleted',
			'lesson-running',
		);
	}
	await deleteLesson(firestore, main);
}

export async function deleteRemoved(
	firestore: Firestore,
	actorUid: string,
	req: ClassDeleteRemovedRequest,
): Promise<ClassDeleteRemovedResponse> {
	switch (req?.kind) {
		case 'plan':
			await deletePlan(firestore, actorUid, requireId(req.planId, 'planId'));
			break;
		case 'game':
			await deleteGame(
				firestore,
				actorUid,
				requireId(req.planId, 'planId'),
				requireId(req.gameId, 'gameId'),
			);
			break;
		case 'lesson':
			await deleteOneLesson(firestore, actorUid, requireId(req.mainId, 'mainId'));
			break;
		default:
			throw new ClassroomError('invalid-argument', 'kind must be plan, game or lesson');
	}

	return { deleted: true, kind: req.kind };
}
