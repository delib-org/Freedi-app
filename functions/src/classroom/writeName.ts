import { FieldValue } from 'firebase-admin/firestore';
import type { Firestore } from 'firebase-admin/firestore';
import { tableAssignmentNameKey } from '@freedi/shared-types';
import type { StatementSubscription } from '@freedi/shared-types';
import { subscriptionRef } from './classroomAccess';
import { ClassroomError } from './classroomErrors';
import {
	isActiveStudent,
	isNamedStudent,
	isUsedInLesson,
	nameClaimRef,
	nameKeyOf,
} from './studentName';
import { stampPlace } from './studentPlace';

/**
 * Two students sending the same name at the same moment both pass the look at the class, so
 * the write goes through one claim doc per lesson and name: the transaction of the second one
 * is run again and finds the first. A claim is only believed while its holder still has the
 * name, so it never has to be released.
 */

export function nameTaken(): ClassroomError {
	return new ClassroomError('already-exists', 'This name is already taken', 'name-taken');
}

export interface NameWrite {
	mainId: string;
	uid: string;
	name: string;
	now: number;
	/** Throws when this subscription may not take the name. */
	check: (sub: StatementSubscription | undefined) => void;
	/** Also bring a phone whose seat moved away back into the lesson. */
	revive?: boolean;
}

export async function writeName(
	firestore: Firestore,
	{ mainId, uid, name, now, check, revive }: NameWrite,
): Promise<void> {
	const key = tableAssignmentNameKey(name);
	const ownRef = subscriptionRef(firestore, mainId, uid);
	// Before the look at the class: nobody else may learn which names are in the lesson.
	check((await ownRef.get()).data() as StatementSubscription | undefined);
	if (await isUsedInLesson(firestore, mainId, uid, key)) throw nameTaken();

	const claimRef = nameClaimRef(firestore, mainId, key);
	await firestore.runTransaction(async (tx) => {
		const [own, claim] = await Promise.all([tx.get(ownRef), tx.get(claimRef)]);
		const sub = own.data() as StatementSubscription | undefined;
		check(sub);
		const holderId = (claim.data() as { uid?: string } | undefined)?.uid;
		if (holderId && holderId !== uid) {
			const holder = (await tx.get(subscriptionRef(firestore, mainId, holderId))).data() as
				| StatementSubscription
				| undefined;
			if (isActiveStudent(holder) && nameKeyOf(holder) === key) throw nameTaken();
		}
		tx.set(claimRef, { mainId, uid, lastUpdate: now });
		// Not on a rename: only the step into being a named student of this lesson.
		const isBack = revive === true && typeof sub?.seatMovedAt === 'number';
		const isNew = !isNamedStudent(sub) && (isBack || typeof sub?.seatMovedAt !== 'number');
		if (isNew) stampPlace(tx, firestore, { mainId, uid, since: now });
		tx.update(ownRef, {
			'user.displayName': name,
			renameRequested: false,
			lastUpdate: now,
			...(revive && typeof sub?.seatMovedAt === 'number'
				? { seatMovedAt: FieldValue.delete() }
				: {}),
		});
	});
}
