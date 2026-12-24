import { onCall, CallableRequest } from 'firebase-functions/v2/https';
import { functionConfig } from '@freedi/shared-types';
import type { ClassDeleteRemovedRequest, ClassDeleteRemovedResponse } from '@freedi/shared-types';
import { db } from '../db';
import { RATE_BUDGETS } from '../config/rateBudgets';
import { requireUid } from './classroomAccess';
import { toHttpsError } from './classroomErrors';
import { enforceClassRateLimit } from './classroomRateLimit';
import { deleteRemoved } from './deleteRemoved/deleteRemoved';

/** A lesson with thousands of answers and ratings takes minutes to delete; the default 60 s is not enough. */
const DELETE_TIMEOUT_SECONDS = 540;

/** The id the rate limit counts against: the item being deleted. */
function scopeOf(data: ClassDeleteRemovedRequest | undefined): { id: unknown; name: string } {
	if (data?.kind === 'lesson') return { id: data.mainId, name: 'mainId' };

	return {
		id: data?.kind === 'game' || data?.kind === 'plan' ? data.planId : undefined,
		name: 'planId',
	};
}

/**
 * `classDeleteRemoved`: permanent delete of a removed plan, game or lesson
 * (docs/ia/join-class-remove-lessons.md 11). Rules are checked in deleteRemoved; the Firestore
 * rules still refuse every client delete.
 */
export const classDeleteRemoved = onCall(
	{ region: functionConfig.region, timeoutSeconds: DELETE_TIMEOUT_SECONDS },
	async (
		request: CallableRequest<ClassDeleteRemovedRequest>,
	): Promise<ClassDeleteRemovedResponse> => {
		let uid: string | undefined;
		try {
			uid = requireUid(request);
			const scope = scopeOf(request.data);
			await enforceClassRateLimit(
				request,
				RATE_BUDGETS.classDeleteRemoved,
				uid,
				scope.id,
				scope.name,
			);

			return await deleteRemoved(db, uid, request.data);
		} catch (error) {
			throw toHttpsError(error, {
				operation: 'classroom.classDeleteRemoved',
				userId: uid,
				statementId: request.data?.kind === 'lesson' ? request.data.mainId : undefined,
				metadata: { kind: request.data?.kind },
			});
		}
	},
);
