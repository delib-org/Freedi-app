import { onCall, CallableRequest } from 'firebase-functions/v2/https';
import type { Firestore } from 'firebase-admin/firestore';
import {
	CLASS_GAME_KIND,
	Role,
	functionConfig,
	lessonStatusOf,
	tableAssignmentNameKey,
} from '@freedi/shared-types';
import type {
	ClassSaveNameRequest,
	ClassSaveNameResponse,
	Statement,
	StatementSubscription,
} from '@freedi/shared-types';
import { db } from '../db';
import { RATE_BUDGETS } from '../config/rateBudgets';
import { logError } from '../utils/errorHandling';
import { loadMain, requireId, requireUid } from './classroomAccess';
import { ClassroomError, toHttpsError } from './classroomErrors';
import { enforceClassRateLimit } from './classroomRateLimit';
import { updateClassStudentCount } from './classStudentCount';
import { assertLessonNotEnded } from './lessonStatusGuard';
import { withdrawReturnRequest } from './registration/seatClaims';
import { cleanName, nameKeyOf } from './studentName';
import { writeName } from './writeName';

/**
 * `classSaveName`: a student takes a name in a lesson. No two active students of one lesson
 * keep the same name, which a phone cannot check (it may not read the class list). In a needs
 * game a student may also fix their own name (`change`) while the lesson runs.
 */

/** The caller's own subscription may take `key`: it has no name, or the teacher asked for one. */
function mayName(sub: StatementSubscription | undefined, key: string, mayChange: boolean): void {
	if (!sub) throw new ClassroomError('not-found', 'Join the lesson first');
	if (sub.role === Role.banned) {
		throw new ClassroomError('permission-denied', 'You cannot join this lesson');
	}
	const current = nameKeyOf(sub);
	if (current && current !== key && sub.renameRequested !== true && !mayChange) {
		throw new ClassroomError('failed-precondition', 'The name is set', 'name-already-set');
	}
}

/** A student renames themself only in a needs game, where no other doc keeps a copy of the name. */
function assertMayChange(main: Statement): void {
	const status = lessonStatusOf(main.statementSettings?.lessonPlan);
	const isNeeds = main.statementSettings?.classGameKind === CLASS_GAME_KIND.needs;
	if (!isNeeds || status === 'paused' || status === 'ended') {
		throw new ClassroomError('failed-precondition', 'The name cannot change now', 'not-live');
	}
}

export async function saveName(
	firestore: Firestore,
	uid: string,
	req: ClassSaveNameRequest,
	now: () => number = Date.now,
): Promise<ClassSaveNameResponse> {
	const mainId = requireId(req?.mainId, 'mainId');
	const name = cleanName(req?.name);
	if (!name) throw new ClassroomError('invalid-argument', 'name is required');
	const key = tableAssignmentNameKey(name);
	const main = await loadMain(firestore, mainId);
	assertLessonNotEnded(main);
	const isChange = req.change === true;
	if (isChange) assertMayChange(main);
	const isNeeds = main.statementSettings?.classGameKind === CLASS_GAME_KIND.needs;
	let wasBack = false;

	await writeName(firestore, {
		mainId,
		uid,
		name,
		now: now(),
		// A phone whose seat moved away is somebody else now, and may say who.
		revive: isNeeds,
		check: (sub) => {
			wasBack = isNeeds && typeof sub?.seatMovedAt === 'number';
			mayName(sub, key, isChange || wasBack);
		},
	});
	if (isNeeds) await afterNeedsName(firestore, mainId, uid);

	return { name };
}

/** The name is saved: a request to return is dropped, and the class is counted again. */
async function afterNeedsName(firestore: Firestore, mainId: string, uid: string): Promise<void> {
	try {
		await withdrawReturnRequest(firestore, uid, mainId);
		await updateClassStudentCount(firestore, mainId);
	} catch (error) {
		logError(error, {
			operation: 'classroom.classSaveName.after',
			userId: uid,
			statementId: mainId,
		});
	}
}

export const classSaveName = onCall(
	{ region: functionConfig.region },
	async (request: CallableRequest<ClassSaveNameRequest>): Promise<ClassSaveNameResponse> => {
		let uid: string | undefined;
		try {
			uid = requireUid(request);
			await enforceClassRateLimit(
				request,
				RATE_BUDGETS.classSaveName,
				uid,
				request.data?.mainId,
				'mainId',
			);

			return await saveName(db, uid, request.data);
		} catch (error) {
			throw toHttpsError(error, {
				operation: 'classroom.classSaveName',
				userId: uid,
				statementId: request.data?.mainId,
			});
		}
	},
);
