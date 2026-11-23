import { onCall, CallableRequest } from 'firebase-functions/v2/https';
import type { Firestore } from 'firebase-admin/firestore';
import { functionConfig } from '@freedi/shared-types';
import type { ClassResolveCodeRequest, ClassResolveCodeResponse } from '@freedi/shared-types';
import { db } from '../db';
import { RATE_BUDGETS } from '../config/rateBudgets';
import { enforceCallableRateLimit } from '../utils/rateLimit';
import { requireUid } from './classroomAccess';
import { ClassroomError, toHttpsError } from './classroomErrors';
import { CLASS_CODES_COLLECTION } from './startLesson';

/** A class code is six digits (classCodes/{code}). */
const CLASS_CODE_PATTERN = /^[0-9]{6}$/;

/**
 * `classResolveCode` (any signed-in caller, anonymous included): the lesson
 * behind a six-digit class code (`/c/:code`). Students no longer read
 * `classCodes` directly (audit S9): a million codes could be walked with
 * plain gets. Here every lookup spends the caller's and the address's budget.
 */
export async function resolveCode(
	firestore: Firestore,
	req: ClassResolveCodeRequest,
): Promise<ClassResolveCodeResponse> {
	const code = typeof req?.code === 'string' ? req.code : '';
	if (!CLASS_CODE_PATTERN.test(code)) {
		throw new ClassroomError('invalid-argument', 'code must be six digits');
	}
	const snap = await firestore.collection(CLASS_CODES_COLLECTION).doc(code).get();
	const mainId = (snap.data() as { mainId?: unknown } | undefined)?.mainId;

	return { mainId: typeof mainId === 'string' && mainId ? mainId : null };
}

export const classResolveCode = onCall(
	{ region: functionConfig.region },
	async (request: CallableRequest<ClassResolveCodeRequest>): Promise<ClassResolveCodeResponse> => {
		let uid: string | undefined;
		try {
			uid = requireUid(request);
			await enforceCallableRateLimit(request, RATE_BUDGETS.classResolveCode, uid);

			return await resolveCode(db, request.data);
		} catch (error) {
			throw toHttpsError(error, { operation: 'classroom.classResolveCode', userId: uid });
		}
	},
);
