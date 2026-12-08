import { onCall, CallableRequest } from 'firebase-functions/v2/https';
import type { Firestore } from 'firebase-admin/firestore';
import { functionConfig, tableAssignmentHasArrival } from '@freedi/shared-types';
import type {
	ClassCloseRegistrationRequest,
	ClassCloseRegistrationResponse,
} from '@freedi/shared-types';
import { db } from '../../db';
import { openArrival } from '../../tableAssignment/fn_tablesOpenArrival';
import { setStatus } from '../../tableAssignment/fn_tablesSetStatus';
import { TablesError } from '../../tableAssignment/tablesErrors';
import { assertWorkspaceAdmin, requireId, requireUid } from '../classroomAccess';
import { ClassroomError, toHttpsError } from '../classroomErrors';
import { loadConnectedLesson } from './registrationAccess';

/**
 * `classCloseRegistration` (admin of a connected lesson): closes the
 * registration from Class (Tal, 2026-11-15) through the very function Tables
 * uses, `tablesSetStatus`, which checks that the caller hosts it. A "sit where
 * you like" registration is published in the same press.
 *
 * The button mirrors the Tables primary action (arrival spec D13): while the
 * registration's arrival has not started, the press starts it (`arrivalOpened`);
 * only after that does it arrange the tables. It never arranges a session whose
 * arrival did not start.
 */
export async function closeRegistration(
	firestore: Firestore,
	uid: string,
	req: ClassCloseRegistrationRequest,
	now: number = Date.now(),
): Promise<ClassCloseRegistrationResponse> {
	const mainId = requireId(req?.mainId, 'mainId');
	await assertWorkspaceAdmin(firestore, mainId, uid);
	const { session } = await loadConnectedLesson(firestore, mainId);
	try {
		if (
			tableAssignmentHasArrival(session) &&
			session.status === 'registrationOpen' &&
			session.arrivalOpenedAt === undefined
		) {
			await openArrival(firestore, uid, { sessionId: session.tableAssignmentId }, now);

			return { status: 'registrationOpen', arrivalOpened: true };
		}

		return await setStatus(
			firestore,
			uid,
			{ sessionId: session.tableAssignmentId, status: 'registrationClosed' },
			now,
		);
	} catch (error) {
		// The Tables refusal, as the Class client knows refusals.
		if (error instanceof TablesError) throw new ClassroomError(error.code, error.message);
		throw error;
	}
}

export const classCloseRegistration = onCall(
	{ region: functionConfig.region, timeoutSeconds: 120, memory: '512MiB' },
	async (
		request: CallableRequest<ClassCloseRegistrationRequest>,
	): Promise<ClassCloseRegistrationResponse> => {
		let uid: string | undefined;
		try {
			uid = requireUid(request);

			return await closeRegistration(db, uid, request.data);
		} catch (error) {
			throw toHttpsError(error, {
				operation: 'classroom.classCloseRegistration',
				userId: uid,
				statementId: request.data?.mainId,
			});
		}
	},
);
