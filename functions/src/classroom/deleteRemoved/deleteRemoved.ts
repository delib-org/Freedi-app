import type { Firestore } from 'firebase-admin/firestore';
import { Collections } from '@freedi/shared-types';
import type { ClassDeleteRemovedRequest, ClassDeleteRemovedResponse } from '@freedi/shared-types';
import { requireId } from '../classroomAccess';
import { ClassroomError } from '../classroomErrors';
import { deleteRefs } from './deleteDocs';
import { deleteGame, deletePlan } from './planDelete';
import { deleteLesson } from './lessonFootprint';
import { beginLessonDelete } from './lessonGate';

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
	// Checks every rule and marks the lesson as being deleted, in one transaction, before anything goes.
	const main = await beginLessonDelete(firestore, actorUid, mainId);
	if (main) {
		await deleteLesson(firestore, main, actorUid);

		return;
	}
	// The root is gone: a crash between it and the creator's subscription leaves that one behind.
	await deleteRefs(firestore, [
		firestore.collection(Collections.statementsSubscribe).doc(`${actorUid}--${mainId}`),
	]);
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
