import type { Firestore } from 'firebase-admin/firestore';
import {
	NEEDS_GAME_STATUS,
	NEEDS_REFUSAL,
	Role,
	opensGroups,
	paceAfterSeating,
} from '@freedi/shared-types';
import type {
	ClassNeedsGame,
	ClassNeedsResponse,
	ClassTable,
	StatementSubscription,
} from '@freedi/shared-types';
import { subscriptionRef } from '../../classroomAccess';
import { ClassroomError } from '../../classroomErrors';
import { removeMember } from '../../tableMembership';
import { dealToNewcomer } from '../compare/deal';
import { seatAtRating } from '../rating/newSeat';
import { seatAt } from '../seats/seatPlan';
import { readSeats, writeSeats } from '../seats/seatStore';

/** Out of the turns too: a speaker who leaves frees the floor. */
function paceWithout(pace: NonNullable<ClassTable['pace']>, uid: string): ClassTable['pace'] {
	const next = { ...pace, spokenUids: pace.spokenUids.filter((other) => other !== uid) };
	if (next.speakerUid === uid) delete next.speakerUid;

	return next;
}

/** Off the table, with the pen and the floor freed. The needs game has no presses that could move the table on. */
export function without(table: ClassTable, uid: string, now: number): ClassTable {
	const seatedAt = { ...table.seatedAt };
	delete seatedAt[uid];
	const next: ClassTable = { ...removeMember(table, uid, now, null, true), seatedAt };
	if (table.pace) next.pace = paceWithout(table.pace, uid);

	return next;
}

/**
 * `next` is `before` with one more student: a group that already writes is not pulled back to
 * its round by a newcomer.
 */
export function keepingPace(
	game: ClassNeedsGame,
	before: ClassTable,
	next: ClassTable,
	uid: string,
	now: number,
): ClassTable {
	const pace = paceAfterSeating(game, before, uid, now);

	return pace ? { ...next, pace } : next;
}

/**
 * The teacher moves one student to another group, or seats one who has none. Works while the
 * game is paused, as in every game of Class; an ended game stays as it was played.
 */
export async function moveStudent(
	firestore: Firestore,
	mainId: string,
	{ uid, toTableId }: { uid: string; toTableId: string },
	now: number,
): Promise<ClassNeedsResponse> {
	const subRef = subscriptionRef(firestore, mainId, uid);

	const response = await firestore.runTransaction(async (tx): Promise<ClassNeedsResponse> => {
		const [seats, subSnap] = await Promise.all([readSeats(tx, firestore, mainId), tx.get(subRef)]);
		const { game, tables } = seats;
		if (game.status === NEEDS_GAME_STATUS.ended) {
			return { ok: false, reason: NEEDS_REFUSAL.notLive };
		}
		if ((subSnap.data() as StatementSubscription | undefined)?.role !== Role.member) {
			throw new ClassroomError('not-found', 'This student is not in the lesson');
		}
		const target = tables.find((table) => table.tableId === toTableId);
		if (!target) throw new ClassroomError('not-found', 'This group does not exist');
		if (!target.memberUids.includes(uid)) {
			const next = tables.map((table) => {
				if (table === target) return keepingPace(game, table, seatAt(table, uid, now), uid, now);

				return table.memberUids.includes(uid) ? without(table, uid, now) : table;
			});
			// While students open the groups, a group that empties is gone, and its code with it.
			const isOpening =
				opensGroups(game.plan) && game.plan.steps[game.stepIndex]?.type === 'seating';
			const kept = isOpening ? next.filter(({ memberUids }) => memberUids.length > 0) : next;
			writeSeats(tx, firestore, seats, kept, now);
			tx.update(subRef, { tableId: toTableId, lastUpdate: now });
		}

		return { ok: true, seq: game.seq };
	});
	// Also when they were seated before: the deal may be what failed.
	if (response.ok) {
		await dealToNewcomer(firestore, mainId, uid, now);
		await seatAtRating(firestore, mainId, uid, now);
	}

	return response;
}
