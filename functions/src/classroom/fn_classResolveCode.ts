import { onCall, CallableRequest } from 'firebase-functions/v2/https';
import type { Firestore } from 'firebase-admin/firestore';
import { Collections, functionConfig, lessonStatusOf } from '@freedi/shared-types';
import type { Statement } from '@freedi/shared-types';
import type { ClassResolveCodeRequest, ClassResolveCodeResponse } from '@freedi/shared-types';
import { db } from '../db';
import { RATE_BUDGETS } from '../config/rateBudgets';
import { enforceCallableRateLimit, isExhausted } from '../utils/rateLimit';
import { requireUid } from './classroomAccess';
import { ClassroomError, toHttpsError } from './classroomErrors';
import { CLASS_CODES_COLLECTION } from './startLesson';

/** A class code is six digits (classCodes/{code}). */
const CLASS_CODE_PATTERN = /^[0-9]{6}$/;

/**
 * `classResolveCode` (any signed-in caller, anonymous included): the lesson
 * behind a six-digit class code (`/c/:code`). Students no longer read
 * `classCodes` directly (audit S9): a million codes could be walked with
 * plain gets. Here every lookup spends the caller's budget and the global one (not the address's:
 * a classroom shares one, see rateBudgets.ts).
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
	if (typeof mainId !== 'string' || !mainId) return { mainId: null };

	// An ended or removed lesson's code answers exactly as an unknown code (class
	// pentest M-3): a walked code space must not reveal lessons that once existed.
	const main = (await firestore.collection(Collections.statements).doc(mainId).get()).data() as
		| Statement
		| undefined;
	if (!main || !isLessonOpenForCode(main)) return { mainId: null };

	return { mainId };
}

function isLessonOpenForCode(main: Statement): boolean {
	const removed = main.statementSettings?.lessonRemovedAt;
	if (typeof removed === 'number') return false;

	return lessonStatusOf(main.statementSettings?.lessonPlan) !== 'ended';
}

/**
 * A miss costs a second slot (class pentest M-3): a hit is a student arriving, a
 * miss is a typo or a guess, and guessing is what the budget is for. Exhaustion
 * here is not shown, so a miss answers like any other; the NEXT lookup is refused
 * by the charge made before it.
 */
async function chargeMiss(
	request: CallableRequest<ClassResolveCodeRequest>,
	uid: string,
): Promise<void> {
	try {
		await enforceCallableRateLimit(request, RATE_BUDGETS.classResolveCode, uid);
	} catch (error) {
		if (!isExhausted(error)) throw error;
	}
}

/**
 * Kept warm (entry speed, T2): a class types its codes in the same few seconds, and a cold start
 * of this bundle (about 210 MB, 512 MiB) put the first students seconds behind. One idle instance
 * costs a small fixed monthly amount and nothing else changes.
 */
const WARM_INSTANCES = 1;

export const classResolveCode = onCall(
	{ region: functionConfig.region, minInstances: WARM_INSTANCES },
	async (request: CallableRequest<ClassResolveCodeRequest>): Promise<ClassResolveCodeResponse> => {
		let uid: string | undefined;
		try {
			uid = requireUid(request);
			await enforceCallableRateLimit(request, RATE_BUDGETS.classResolveCode, uid);
			const resolved = await resolveCode(db, request.data);
			if (resolved.mainId === null) await chargeMiss(request, uid);

			return resolved;
		} catch (error) {
			throw toHttpsError(error, { operation: 'classroom.classResolveCode', userId: uid });
		}
	},
);
