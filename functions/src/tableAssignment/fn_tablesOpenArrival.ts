import { onCall, CallableRequest } from 'firebase-functions/v2/https';
import type { Firestore } from 'firebase-admin/firestore';
import { functionConfig, tableAssignmentHasArrival } from '@freedi/shared-types';
import type { TablesOpenArrivalRequest, TablesOpenArrivalResponse } from '@freedi/shared-types';
import { db } from '../db';
import { actorFrom, assertHost, readSession, requireId, sessionRef } from './tablesAccess';
import { TablesError, toHttpsError } from './tablesErrors';

/**
 * `tablesOpenArrival` (host): "פתיחת ההגעה". While registration is open it starts
 * arrival at the event: from then on "arrange tables" seats only the people
 * who arrived. Idempotent (the first time stays). Refused for older
 * choose-a-table sessions, which have no arrival (D12).
 */
export async function openArrival(
	firestore: Firestore,
	uid: string,
	req: TablesOpenArrivalRequest,
	now: number = Date.now(),
): Promise<TablesOpenArrivalResponse> {
	const sessionId = requireId(req?.sessionId, 'sessionId');

	return firestore.runTransaction(async (tx) => {
		const session = await readSession(tx, firestore, sessionId);
		assertHost(session, uid);
		if (!tableAssignmentHasArrival(session)) {
			throw new TablesError('failed-precondition', 'This session has no arrival');
		}
		if (session.arrivalOpenedAt !== undefined) return { arrivalOpenedAt: session.arrivalOpenedAt };
		if (session.status !== 'registrationOpen') {
			throw new TablesError(
				'failed-precondition',
				'Arrival starts while registration is open',
				'registration-closed',
			);
		}
		tx.update(sessionRef(firestore, sessionId), { arrivalOpenedAt: now, lastUpdate: now });

		return { arrivalOpenedAt: now };
	});
}

export const tablesOpenArrival = onCall(
	{ region: functionConfig.region, memory: '512MiB' },
	async (
		request: CallableRequest<TablesOpenArrivalRequest>,
	): Promise<TablesOpenArrivalResponse> => {
		let uid: string | undefined;
		try {
			uid = actorFrom(request).uid;

			return await openArrival(db, uid, request.data);
		} catch (error) {
			throw toHttpsError(error, {
				operation: 'tableAssignment.tablesOpenArrival',
				userId: uid,
				metadata: { sessionId: request.data?.sessionId },
			});
		}
	},
);
