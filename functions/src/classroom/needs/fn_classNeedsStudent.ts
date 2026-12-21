import { onCall, CallableRequest } from 'firebase-functions/v2/https';
import type { Firestore } from 'firebase-admin/firestore';
import { functionConfig } from '@freedi/shared-types';
import type { ClassNeedsResponse, ClassNeedsStudentRequest } from '@freedi/shared-types';
import { db } from '../../db';
import { RATE_BUDGETS } from '../../config/rateBudgets';
import { requireId, requireUid } from '../classroomAccess';
import { ClassroomError, toHttpsError } from '../classroomErrors';
import { enforceClassRateLimit } from '../classroomRateLimit';
import { nudge } from './nudge';

/**
 * `classNeedsStudent`: what a phone asks of a needs game. Today only the nudge, which
 * needs no membership check: it can move the class only when the server's own clock is
 * over, so an outsider gains nothing by sending it.
 */
export async function needsStudent(
	firestore: Firestore,
	req: ClassNeedsStudentRequest,
	now: () => number = Date.now,
): Promise<ClassNeedsResponse> {
	const mainId = requireId(req?.mainId, 'mainId');
	if (req.action !== 'nudge') throw new ClassroomError('invalid-argument', 'Unknown game action');

	return nudge(firestore, mainId, req.expectedSeq, now());
}

export const classNeedsStudent = onCall(
	{ region: functionConfig.region },
	async (request: CallableRequest<ClassNeedsStudentRequest>): Promise<ClassNeedsResponse> => {
		let uid: string | undefined;
		try {
			uid = requireUid(request);
			await enforceClassRateLimit(
				request,
				RATE_BUDGETS.classNeedsStudent,
				uid,
				request.data?.mainId,
				'mainId',
			);

			return await needsStudent(db, request.data);
		} catch (error) {
			throw toHttpsError(error, {
				operation: 'classroom.classNeedsStudent',
				userId: uid,
				statementId: request.data?.mainId,
				metadata: { action: request.data?.action },
			});
		}
	},
);
