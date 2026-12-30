import type { DocumentReference, Firestore, Transaction } from 'firebase-admin/firestore';
import { CLASS_NEEDS_SERVER_SUBCOLLECTION } from '@freedi/shared-types';
import { needsGameRef } from './needs/engine/gameRef';

/**
 * Since when a phone's student has had their place under a name. It decides which of two
 * identities was there first. Kept where only the server reads and writes (no rule matches the
 * subcollection); whatever a phone says about itself is not asked.
 */

interface StudentPlace {
	uid: string;
	since: number;
}

export const placeRef = (firestore: Firestore, mainId: string, uid: string): DocumentReference =>
	needsGameRef(firestore, mainId).collection(CLASS_NEEDS_SERVER_SUBCOLLECTION).doc(`place--${uid}`);

/** Undefined when unknown: they came in before this was kept, or named without the server. */
export function sinceOf(data: unknown): number | undefined {
	return (data as StudentPlace | undefined)?.since;
}

/** A nameless or retired identity is a named student from now on. */
export function stampPlace(
	tx: Transaction,
	firestore: Firestore,
	{ mainId, uid, since }: { mainId: string; uid: string; since: number },
): void {
	tx.set(placeRef(firestore, mainId, uid), { uid, since });
}

/** The phone that goes on takes the held one's time with the seat, an unknown time too. */
export function handOverPlace(
	tx: Transaction,
	firestore: Firestore,
	{ mainId, fromUid, heldUid }: { mainId: string; fromUid: string; heldUid: string },
	heldSince: number | undefined,
): void {
	if (heldSince === undefined) tx.delete(placeRef(firestore, mainId, fromUid));
	else stampPlace(tx, firestore, { mainId, uid: fromUid, since: heldSince });
	tx.delete(placeRef(firestore, mainId, heldUid));
}
