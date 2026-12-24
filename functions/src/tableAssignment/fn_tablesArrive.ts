import { onCall, CallableRequest } from 'firebase-functions/v2/https';
import type { Firestore } from 'firebase-admin/firestore';
import {
	functionConfig,
	isTableAssignmentSplitByTopic,
	tableAssignmentHasArrival,
	tableAssignmentParticipantId,
} from '@freedi/shared-types';
import type {
	TableAssignmentParticipant,
	TablesArriveRequest,
	TablesArriveResponse,
} from '@freedi/shared-types';
import { db } from '../db';
import { withArrival, writeRegistration } from './arrival';
import { planSplitLatecomerSeat } from './directClose';
import { readPublishedRun, runSeats } from './publishedSeating';
import { actorFrom, participantRef, readSession, requireId } from './tablesAccess';
import { TablesError, toHttpsError } from './tablesErrors';

/**
 * `tablesArrive` (the participant themself): "אני כאן". Records the arrival of
 * the caller's registration; idempotent (the first time stays). Allowed once
 * the host started arrival, in the ranked preview window (it is recorded and
 * the person is a latecomer), and after publishing, where a split session
 * seats a person who chose a topic at once, as a latecomer's save does.
 */
export async function arrive(
	firestore: Firestore,
	uid: string,
	req: TablesArriveRequest,
	now: number = Date.now(),
): Promise<TablesArriveResponse> {
	const sessionId = requireId(req?.sessionId, 'sessionId');
	const ref = participantRef(firestore, tableAssignmentParticipantId(sessionId, uid));

	return firestore.runTransaction(async (tx) => {
		const session = await readSession(tx, firestore, sessionId);
		if (!tableAssignmentHasArrival(session)) {
			throw new TablesError('failed-precondition', 'This session has no arrival');
		}
		if (session.status === 'draft' || session.status === 'ended') {
			throw new TablesError(
				'failed-precondition',
				'Registration is not open',
				'registration-closed',
			);
		}
		if (session.status === 'registrationOpen' && session.arrivalOpenedAt === undefined) {
			throw new TablesError('failed-precondition', 'Arrival has not started', 'arrival-not-open');
		}
		const snap = await tx.get(ref);
		if (!snap.exists) {
			throw new TablesError('failed-precondition', 'Register first', 'not-registered');
		}
		const stored = snap.data() as TableAssignmentParticipant;
		const published =
			session.status === 'published' ? await readPublishedRun(tx, firestore, session) : undefined;
		const seat =
			published && !runSeats(published, uid) && isTableAssignmentSplitByTopic(session)
				? await planSplitLatecomerSeat(tx, firestore, session, uid, stored.preferences[0])
				: undefined;

		// ---- writes (all reads are done) ----
		const arrived = withArrival(stored, now);

		if (arrived !== stored) writeRegistration(tx, firestore, arrived);
		seat?.write();

		return {
			arrivedAt: arrived.arrivedAt ?? now,
			...(seat ? { tableIndex: seat.tableIndex } : {}),
		};
	});
}

export const tablesArrive = onCall(
	{ region: functionConfig.region, memory: '512MiB' },
	async (request: CallableRequest<TablesArriveRequest>): Promise<TablesArriveResponse> => {
		let uid: string | undefined;
		try {
			uid = actorFrom(request).uid;

			return await arrive(db, uid, request.data);
		} catch (error) {
			throw toHttpsError(error, {
				operation: 'tableAssignment.tablesArrive',
				userId: uid,
				metadata: { sessionId: request.data?.sessionId },
			});
		}
	},
);
