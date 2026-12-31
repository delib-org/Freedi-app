import type { Firestore } from 'firebase-admin/firestore';
import {
	CLASS_NEED_CHOICES_COLLECTION,
	NEEDS_REFUSAL,
	Role,
	needsStudentDocId,
	seatsLatecomers,
} from '@freedi/shared-types';
import type {
	ClassNeedChoice,
	ClassNeedsResponse,
	Rng,
	StatementSubscription,
} from '@freedi/shared-types';
import { subscriptionRef } from '../../classroomAccess';
import { ClassroomError } from '../../classroomErrors';
import { dealToNewcomer } from '../compare/deal';
import { seatAtRating } from '../rating/newSeat';
import { isLive } from '../engine/live';
import { cleanRanked } from '../pick/needChoices';
import { mixKeyOf } from '../seams/resolve';
import type { LateInput } from '../seams/types';
import { withdrawReturnRequest } from '../../registration/seatClaims';
import { nameKeyOf } from '../../studentName';
import { paceOfLatecomers } from '../seats/latePace';
import { seatOne } from '../seats/seatPlan';
import { readSeats, readStudents, writeSeats } from '../seats/seatStore';

/**
 * A student who comes after the class was divided: keeps their answer to what the groups are
 * mixed by and the needs they picked, and seats them, in one write. Asking twice finds them seated and changes nothing.
 */
export async function lateJoin(
	firestore: Firestore,
	{ mainId, uid, now }: { mainId: string; uid: string; now: number },
	input: LateInput,
	rng: Rng = Math.random,
): Promise<ClassNeedsResponse> {
	const subRef = subscriptionRef(firestore, mainId, uid);

	const response = await firestore.runTransaction(async (tx): Promise<ClassNeedsResponse> => {
		const [seats, students, subSnap] = await Promise.all([
			readSeats(tx, firestore, mainId),
			readStudents(tx, firestore, mainId),
			tx.get(subRef),
		]);
		const { game, tables } = seats;
		const sub = subSnap.data() as StatementSubscription | undefined;
		if (sub?.role !== Role.member) {
			throw new ClassroomError('permission-denied', 'Join the lesson first');
		}
		const mine = tables.find(({ memberUids }) => memberUids.includes(uid));
		if (mine) {
			if (sub.tableId !== mine.tableId) tx.update(subRef, { tableId: mine.tableId });

			return { ok: true, seq: game.seq };
		}
		if (!isLive(game)) return { ok: false, reason: NEEDS_REFUSAL.notLive };
		if (nameKeyOf(sub) === '') return { ok: false, reason: NEEDS_REFUSAL.noName };
		// A phone whose seat moved to another is not seated again by itself.
		if (typeof sub.seatMovedAt === 'number') return { ok: false, reason: NEEDS_REFUSAL.notNow };
		if (!seatsLatecomers(game)) return { ok: false, reason: NEEDS_REFUSAL.notNow };

		const mixKey = mixKeyOf(game);
		const answer = mixKey.readLate(input);
		const buckets = new Map(
			await mixKey.bucketsOf(firestore, mainId, students, (...refs) => tx.getAll(...refs)),
		);
		if (answer) buckets.set(uid, answer);
		const next = seatOne(tables, uid, buckets, mixKey.bucketOrder, {
			mainId,
			size: game.plan.rules.tableSize,
			now,
			rng,
		});
		const ranked = cleanRanked(game, Array.isArray(input.ranked) ? input.ranked : []);
		if (ranked.length > 0) {
			const choice: ClassNeedChoice = {
				mainId,
				uid,
				ranked,
				needsVersion: game.needsVersion,
				confirmedAt: now,
				late: true,
				updatedAt: now,
			};
			tx.set(
				firestore.collection(CLASS_NEED_CHOICES_COLLECTION).doc(needsStudentDocId(mainId, uid)),
				choice,
			);
		}
		if (answer) mixKey.storeLate(tx, firestore, { mainId, uid, now }, answer);
		writeSeats(tx, firestore, seats, paceOfLatecomers(game, tables, next.tables, now), now);
		tx.update(subRef, {
			tableId: next.tableId,
			joinedStepKey: game.plan.steps[game.stepIndex].key,
			lastUpdate: now,
		});

		return { ok: true, seq: game.seq };
	});
	// Also when they were seated before: the deal may be what failed.
	if (response.ok) {
		await dealToNewcomer(firestore, mainId, uid, now);
		await seatAtRating(firestore, mainId, uid, now);
		// "No, I just came in": a request to return would only wait on the teacher's bar.
		await withdrawReturnRequest(firestore, uid, mainId);
	}

	return response;
}
