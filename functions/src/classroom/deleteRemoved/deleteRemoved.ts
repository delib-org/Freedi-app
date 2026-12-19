import type { Firestore } from 'firebase-admin/firestore';
import { Collections } from '@freedi/shared-types';
import type { ClassDeleteRemovedRequest, ClassDeleteRemovedResponse } from '@freedi/shared-types';
import { requireId } from '../classroomAccess';
import { ClassroomError } from '../classroomErrors';
import { deleteRefs } from './deleteDocs';
import { beginForcedPlanDelete, deleteGame, deletePlan } from './planDelete';
import { deleteLesson } from './lessonFootprint';
import { beginLessonDelete } from './lessonGate';

/**
 * `classDeleteRemoved`: permanent delete of something already on the removed list. The rules
 * live here, not in the client: an item that is not removed, a plan or game that still has
 * lessons, a lesson that is running, and anyone but the owner (plan, game) or the creator
 * (lesson) are all refused. A missing item means an earlier call already finished: answered as
 * deleted, so a retry after a lost reply is safe.
 *
 * `force` deletes a lesson in any state, and a plan together with its lessons (spec, section 12).
 * Who may delete stays the same.
 */

async function deleteOneLesson(
	firestore: Firestore,
	actorUid: string,
	mainId: string,
	force: boolean,
): Promise<void> {
	// Checks every rule and marks the lesson as being deleted, in one transaction, before anything goes.
	const main = await beginLessonDelete(firestore, actorUid, mainId, force);
	if (main) {
		await deleteLesson(firestore, main, actorUid, force);

		return;
	}
	// The root is gone: a crash between it and the creator's subscription leaves that one behind.
	await deleteRefs(firestore, [
		firestore.collection(Collections.statementsSubscribe).doc(`${actorUid}--${mainId}`),
	]);
}

/**
 * A plan with everything played from it. The plan is marked first, so no lesson can start from it
 * meanwhile; its lessons go one by one; the plan goes last, by the ordinary delete, which checks
 * again that no lesson is left. A call that stopped half-way is finished by the same call.
 */
async function forceDeletePlan(
	firestore: Firestore,
	actorUid: string,
	planId: string,
): Promise<void> {
	const lessonIds = await beginForcedPlanDelete(firestore, actorUid, planId);
	for (const mainId of lessonIds) await deleteOneLesson(firestore, actorUid, mainId, true);
	await deletePlan(firestore, actorUid, planId);
}

export async function deleteRemoved(
	firestore: Firestore,
	actorUid: string,
	req: ClassDeleteRemovedRequest,
): Promise<ClassDeleteRemovedResponse> {
	switch (req?.kind) {
		case 'plan': {
			const planId = requireId(req.planId, 'planId');
			if (req.force === true) await forceDeletePlan(firestore, actorUid, planId);
			else await deletePlan(firestore, actorUid, planId);
			break;
		}
		case 'game':
			await deleteGame(
				firestore,
				actorUid,
				requireId(req.planId, 'planId'),
				requireId(req.gameId, 'gameId'),
			);
			break;
		case 'lesson':
			await deleteOneLesson(
				firestore,
				actorUid,
				requireId(req.mainId, 'mainId'),
				req.force === true,
			);
			break;
		default:
			throw new ClassroomError('invalid-argument', 'kind must be plan, game or lesson');
	}

	return { deleted: true, kind: req.kind };
}
