import type { Firestore } from 'firebase-admin/firestore';
import {
	NEEDS_GAME_STATUS,
	NEEDS_REFUSAL,
	Role,
	tableAssignmentNameKey,
} from '@freedi/shared-types';
import type {
	ClassNeedsResponse,
	ClassSeatClaim,
	StatementSubscription,
} from '@freedi/shared-types';
import { subscriptionRef } from '../../classroomAccess';
import { ClassroomError } from '../../classroomErrors';
import { seatClaimRef } from '../../registration/seatClaims';
import { cleanName } from '../../studentName';
import { readSeats } from '../seats/seatStore';

/** After the teacher said no, the same phone waits this long before asking under another name. */
export const DENIED_PAUSE_MS = 60_000;

/**
 * A student who is not seated says they were already in the game: a claim for the teacher.
 * One per phone. The answer is the same whether or not anybody has the name, so it tells
 * nothing about the class.
 */
export async function askReturn(
	firestore: Firestore,
	{ mainId, uid, now }: { mainId: string; uid: string; now: number },
	name: string,
): Promise<ClassNeedsResponse> {
	const fullName = cleanName(name);
	if (!fullName) return { ok: false, reason: NEEDS_REFUSAL.empty };
	const ref = seatClaimRef(firestore, uid, mainId);

	return firestore.runTransaction(async (tx): Promise<ClassNeedsResponse> => {
		const [{ game, tables }, subSnap, claimSnap] = await Promise.all([
			readSeats(tx, firestore, mainId),
			tx.get(subscriptionRef(firestore, mainId, uid)),
			tx.get(ref),
		]);
		if ((subSnap.data() as StatementSubscription | undefined)?.role !== Role.member) {
			throw new ClassroomError('permission-denied', 'Join the lesson first');
		}
		if (game.status === NEEDS_GAME_STATUS.ended) {
			return { ok: false, reason: NEEDS_REFUSAL.notLive };
		}
		if (tables.length === 0) return { ok: false, reason: NEEDS_REFUSAL.noGroupsYet };
		if (tables.some(({ memberUids }) => memberUids.includes(uid))) {
			return { ok: false, reason: NEEDS_REFUSAL.notNow };
		}

		const before = claimSnap.data() as ClassSeatClaim | undefined;
		const isSame =
			before !== undefined &&
			tableAssignmentNameKey(before.fullName) === tableAssignmentNameKey(fullName);
		if (before?.status === 'denied') {
			const isSoon = now - (before.resolvedAt ?? now) < DENIED_PAUSE_MS;
			if (isSame || isSoon) return { ok: false, reason: NEEDS_REFUSAL.notNow };
		}
		const isWaiting = before?.status === 'pending';
		if (isWaiting && before.fullName === fullName) return { ok: true, seq: game.seq };
		const claim: ClassSeatClaim = {
			claimId: ref.id,
			mainId,
			requesterUid: uid,
			fullName,
			seatId: '',
			status: 'pending',
			// A corrected name keeps its place in the teacher's queue.
			createdAt: isWaiting ? before.createdAt : now,
			lastUpdate: now,
		};
		tx.set(ref, claim);

		return { ok: true, seq: game.seq };
	});
}
