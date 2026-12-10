import { onCall, CallableRequest } from 'firebase-functions/v2/https';
import type { Firestore } from 'firebase-admin/firestore';
import { functionConfig, tableAssignmentParticipantId } from '@freedi/shared-types';
import type {
	TableAssignmentParticipant,
	TablesMarkLeadRequest,
	TablesMarkLeadResponse,
} from '@freedi/shared-types';
import { db } from '../db';
import { rosterEntryFrom } from './roster';
import {
	actorFrom,
	assertHost,
	participantRef,
	readSession,
	requireId,
	rosterRef,
} from './tablesAccess';
import { TablesError, toHttpsError } from './tablesErrors';

/**
 * `tablesMarkLead` (host): adds or removes the "can lead a table" mark of one
 * registration (Manage people). Allowed at any stage but `ended`. The lead of a
 * table is derived from the marks, so nothing else is written; a ready preview
 * goes stale on its own because the volunteers are part of its input hash.
 * Calling it for someone who is not registered succeeds and changes nothing.
 */
export async function markLead(
	firestore: Firestore,
	uid: string,
	req: TablesMarkLeadRequest,
): Promise<TablesMarkLeadResponse> {
	const sessionId = requireId(req?.sessionId, 'sessionId');
	const personUid = requireId(req?.uid, 'uid');
	if (typeof req.canLead !== 'boolean') {
		throw new TablesError('invalid-argument', 'canLead must be true or false');
	}
	const canLead = req.canLead;
	const id = tableAssignmentParticipantId(sessionId, personUid);

	return firestore.runTransaction(async (tx) => {
		const session = await readSession(tx, firestore, sessionId);
		assertHost(session, uid);
		if (session.status === 'ended') {
			throw new TablesError('failed-precondition', 'The session has ended');
		}
		const snap = await tx.get(participantRef(firestore, id));
		if (!snap.exists) return { canLeadTable: false };
		const participant = { ...(snap.data() as TableAssignmentParticipant) };

		delete participant.canLeadTable;
		if (canLead) participant.canLeadTable = true;

		tx.set(participantRef(firestore, id), participant);
		tx.set(rosterRef(firestore, id), rosterEntryFrom(participant));

		return { canLeadTable: canLead };
	});
}

export const tablesMarkLead = onCall(
	{ region: functionConfig.region, memory: '512MiB' },
	async (request: CallableRequest<TablesMarkLeadRequest>): Promise<TablesMarkLeadResponse> => {
		let uid: string | undefined;
		try {
			uid = actorFrom(request).uid;

			return await markLead(db, uid, request.data);
		} catch (error) {
			throw toHttpsError(error, {
				operation: 'tableAssignment.tablesMarkLead',
				userId: uid,
				metadata: { sessionId: request.data?.sessionId },
			});
		}
	},
);
