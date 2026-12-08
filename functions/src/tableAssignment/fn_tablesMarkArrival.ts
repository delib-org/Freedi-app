import { onCall, CallableRequest } from 'firebase-functions/v2/https';
import type { Firestore } from 'firebase-admin/firestore';
import {
	functionConfig,
	isTableAssignmentSplitByTopic,
	tableAssignmentParticipantId,
} from '@freedi/shared-types';
import type {
	TableAssignmentParticipant,
	TablesMarkArrivalRequest,
	TablesMarkArrivalResponse,
} from '@freedi/shared-types';
import { db } from '../db';
import { withArrival, writeRegistration } from './arrival';
import { planSplitLatecomerSeat } from './directClose';
import { readPublishedRun, runSeats } from './publishedSeating';
import { actorFrom, assertHost, participantRef, readSession, requireId } from './tablesAccess';
import { TablesError, toHttpsError } from './tablesErrors';

/**
 * `tablesMarkArrival` (host): marks one registration as here ("סימון שהגיע/ה"), or
 * takes the mark back. For the person without a phone, or whose phone did not
 * say "I'm here". Taking it back is refused for someone the published tables
 * seat (Remove frees a seat); marking after publishing seats a split-session
 * person at once. A ready preview goes stale on its own when the pool changes.
 * No-op success for someone who is not registered.
 */
export async function markArrival(
	firestore: Firestore,
	uid: string,
	req: TablesMarkArrivalRequest,
	now: number = Date.now(),
): Promise<TablesMarkArrivalResponse> {
	const sessionId = requireId(req?.sessionId, 'sessionId');
	const personUid = requireId(req?.uid, 'uid');
	if (typeof req.arrived !== 'boolean') {
		throw new TablesError('invalid-argument', 'arrived must be true or false');
	}
	const arrived = req.arrived;
	const ref = participantRef(firestore, tableAssignmentParticipantId(sessionId, personUid));

	return firestore.runTransaction(async (tx) => {
		const session = await readSession(tx, firestore, sessionId);
		assertHost(session, uid);
		if (session.status === 'draft' || session.status === 'ended') {
			throw new TablesError('failed-precondition', `The session is ${session.status}`);
		}
		const snap = await tx.get(ref);
		if (!snap.exists) return { arrived: false };
		const stored = snap.data() as TableAssignmentParticipant;
		const published =
			session.status === 'published' ? await readPublishedRun(tx, firestore, session) : undefined;
		const seated = published ? runSeats(published, personUid) : false;
		if (!arrived && seated) {
			throw new TablesError(
				'failed-precondition',
				'A seated person cannot be unmarked; remove them to free the seat',
				'seated-in-published-run',
			);
		}
		const seat =
			arrived && published && !seated && isTableAssignmentSplitByTopic(session)
				? await planSplitLatecomerSeat(tx, firestore, session, personUid, stored.preferences[0])
				: undefined;

		// ---- writes (all reads are done) ----
		if (arrived) {
			const marked = withArrival(stored, now);

			if (marked !== stored) writeRegistration(tx, firestore, marked);
			seat?.write();

			return { arrived: true, ...(seat ? { tableIndex: seat.tableIndex } : {}) };
		}
		if (stored.arrivedAt !== undefined) {
			const unmarked = { ...stored };

			delete unmarked.arrivedAt;
			writeRegistration(tx, firestore, unmarked);
		}

		return { arrived: false };
	});
}

export const tablesMarkArrival = onCall(
	{ region: functionConfig.region, memory: '512MiB' },
	async (
		request: CallableRequest<TablesMarkArrivalRequest>,
	): Promise<TablesMarkArrivalResponse> => {
		let uid: string | undefined;
		try {
			uid = actorFrom(request).uid;

			return await markArrival(db, uid, request.data);
		} catch (error) {
			throw toHttpsError(error, {
				operation: 'tableAssignment.tablesMarkArrival',
				userId: uid,
				metadata: { sessionId: request.data?.sessionId },
			});
		}
	},
);
