import { onCall, CallableRequest } from 'firebase-functions/v2/https';
import { functionConfig } from '@freedi/shared-types';
import type { ClassPlanLibraryResponse } from '@freedi/shared-types';
import { db } from '../db';
import { RATE_BUDGETS } from '../config/rateBudgets';
import { enforceCallableRateLimit } from '../utils/rateLimit';
import { requireUid } from './classroomAccess';
import { toHttpsError } from './classroomErrors';
import { actorUserOf, requireTeacherAccount } from './classPlanAccess';
import { libraryFor, readPlanLibrary, type OwnedLibraryPlan } from './planLibrary';

/**
 * `classPlanLibrary` (any teacher account, as `classStartLesson` without a class): the plans of the
 * system admins. The answer is the same for everybody, so one instance keeps it for a minute.
 */
const KEEP_MS = 60_000;

let kept: { at: number; library: Promise<OwnedLibraryPlan[]> } | null = null;

function library(now: number): Promise<OwnedLibraryPlan[]> {
	if (kept && now - kept.at < KEEP_MS) return kept.library;
	const reading = readPlanLibrary(db);
	kept = { at: now, library: reading };
	reading.catch(() => {
		kept = null;
	});

	return reading;
}

export const classPlanLibrary = onCall(
	{ region: functionConfig.region },
	async (request: CallableRequest<unknown>): Promise<ClassPlanLibraryResponse> => {
		let uid: string | undefined;
		try {
			uid = requireUid(request);
			requireTeacherAccount(actorUserOf(request, uid));
			await enforceCallableRateLimit(request, RATE_BUDGETS.classPlanLibrary, uid);

			return { plans: libraryFor(uid, await library(Date.now())) };
		} catch (error) {
			throw toHttpsError(error, { operation: 'classroom.classPlanLibrary', userId: uid });
		}
	},
);
