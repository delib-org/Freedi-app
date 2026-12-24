import type { Firestore, Transaction } from 'firebase-admin/firestore';
import {
	isTableAssignmentArrivalOpen,
	tableAssignmentParticipantId,
	tableAssignmentSeatingPool,
} from '@freedi/shared-types';
import type { TableAssignment, TableAssignmentParticipant } from '@freedi/shared-types';
import { rosterEntryFrom } from './roster';
import { participantRef, rosterRef } from './tablesAccess';

/**
 * Arrival (הגעה): the fact that a registered person is at the event. It lives
 * on the private record and on the name card as `arrivedAt`; it is a flag,
 * never a status (IA tables-arrival-and-hosts D1).
 */

/** The people a seating is made from: those who arrived, or everyone for a session that never opened arrival (D2). */
export function seatingPool<T extends { arrivedAt?: number }>(
	session: Pick<TableAssignment, 'status' | 'arrivalOpenedAt' | 'arrangedAt'>,
	people: readonly T[],
): T[] {
	return tableAssignmentSeatingPool(session, people);
}

/** The record as it is after arriving at `now`; the same record when it already arrived. */
export function withArrival(
	participant: TableAssignmentParticipant,
	now: number,
): TableAssignmentParticipant {
	return participant.arrivedAt === undefined ? { ...participant, arrivedAt: now } : participant;
}

/**
 * Saving counts as arriving while arrival is open, and after publishing (a
 * latecomer): the record is marked in the same write that saves it (D5).
 */
export function arrivesBySaving(
	session: Pick<TableAssignment, 'mode' | 'splitByTopic' | 'status' | 'arrivalOpenedAt'>,
): boolean {
	return isTableAssignmentArrivalOpen(session) || session.status === 'published';
}

/** Writes the private record and the name card of a registration. */
export function writeRegistration(
	tx: Transaction,
	firestore: Firestore,
	participant: TableAssignmentParticipant,
): void {
	const id = tableAssignmentParticipantId(participant.sessionId, participant.uid);

	tx.set(participantRef(firestore, id), participant);
	tx.set(rosterRef(firestore, id), rosterEntryFrom(participant));
}

/**
 * Marks a registration as arrived from outside Tables (entering Class by the
 * personal link or by name is arriving, bridge D13). Nothing changes for a
 * person who is not registered, who arrived already, or in a session that ended.
 * Returns whether a mark was written.
 */
export async function markRegistrationArrived(
	firestore: Firestore,
	sessionId: string,
	uid: string,
	now: number = Date.now(),
): Promise<boolean> {
	const id = tableAssignmentParticipantId(sessionId, uid);

	return firestore.runTransaction(async (tx) => {
		const [session, snap] = await Promise.all([
			tx.get(firestore.collection('tableAssignments').doc(sessionId)),
			tx.get(participantRef(firestore, id)),
		]);
		const status = (session.data() as TableAssignment | undefined)?.status;
		if (!snap.exists || !status || status === 'ended' || status === 'draft') return false;
		const stored = snap.data() as TableAssignmentParticipant;
		if (stored.arrivedAt !== undefined) return false;

		writeRegistration(tx, firestore, withArrival(stored, now));

		return true;
	});
}
