import type { DocumentReference, Firestore } from 'firebase-admin/firestore';
import { CLASS_SEAT_CLAIMS_COLLECTION, classSeatClaimId } from '@freedi/shared-types';
import type { ClassSeatClaim } from '@freedi/shared-types';
import { subscriptionRef } from '../classroomAccess';
import { registrationSeatsQuery } from './registrationAccess';
import type { RegistrationSeatDoc } from './registrationAccess';

/**
 * "It's me" requests (audit S1): a name alone never moves a seated student.
 * When the seat is held by a device that is still in the lesson, or by a
 * person the teacher seated without a device, the press files a request the
 * teacher approves or denies (`classResolveSeatClaim`). One doc per requester
 * and lesson, written only here (no client rule allows a write).
 */

export function seatClaimRef(
	firestore: Firestore,
	requesterUid: string,
	mainId: string,
): DocumentReference {
	return firestore
		.collection(CLASS_SEAT_CLAIMS_COLLECTION)
		.doc(classSeatClaimId(requesterUid, mainId));
}

/**
 * Whether someone other than the caller holds the seat right now: a device
 * whose subscription to the lesson still exists (any role: a banned holder
 * counts too, so a removed student cannot win the seat back by name), or a
 * "no device" seat the teacher made. A holder whose subscription is gone is
 * not in the lesson any more: the seat is free to take, as before.
 */
export async function isSeatHeldByOther(
	firestore: Firestore,
	mainId: string,
	ledger: RegistrationSeatDoc | undefined,
	callerUid: string,
): Promise<boolean> {
	if (!ledger) return false;
	if (ledger.classUid && ledger.classUid !== callerUid) {
		return (await subscriptionRef(firestore, mainId, ledger.classUid).get()).exists;
	}
	if (!ledger.classUid && ledger.noDeviceId) return true;

	return false;
}

/** Files (or keeps) the caller's pending request for this seat. Idempotent per seat. */
export async function fileSeatClaim(
	firestore: Firestore,
	input: { mainId: string; callerUid: string; ledger: RegistrationSeatDoc; now: number },
): Promise<void> {
	const { mainId, callerUid, ledger, now } = input;
	const ref = seatClaimRef(firestore, callerUid, mainId);
	const existing = (await ref.get()).data() as ClassSeatClaim | undefined;
	if (existing?.status === 'pending' && existing.seatId === ledger.seatId) return;
	const claim: ClassSeatClaim = {
		claimId: ref.id,
		mainId,
		requesterUid: callerUid,
		fullName: ledger.fullName,
		seatId: ledger.seatId,
		status: 'pending',
		createdAt: now,
		lastUpdate: now,
	};
	await ref.set(claim);
}

/** The caller is in by another way (seated, walk-in): any request of theirs is void. */
export async function withdrawSeatClaim(
	firestore: Firestore,
	callerUid: string,
	mainId: string,
): Promise<void> {
	await seatClaimRef(firestore, callerUid, mainId).delete();
}

/**
 * The registration seat this device already holds in the lesson, if any (class
 * pentest M-1). One device sits at one seat: a second name from the same device
 * is a claim for the teacher, not a second seat. Two equalities, so no composite index.
 */
export async function seatHeldByCaller(
	firestore: Firestore,
	mainId: string,
	callerUid: string,
): Promise<RegistrationSeatDoc | undefined> {
	const held = await registrationSeatsQuery(firestore, mainId)
		.where('classUid', '==', callerUid)
		.limit(1)
		.get();

	return held.docs[0]?.data() as RegistrationSeatDoc | undefined;
}
