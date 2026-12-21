import type { Firestore, Transaction } from 'firebase-admin/firestore';
import { CLASS_GROUP_PROPOSALS_COLLECTION, NEEDS_REFUSAL } from '@freedi/shared-types';
import type {
	ClassNeedsGame,
	ClassNeedsResponse,
	ClassTable,
	NeedsRefusal,
	Rng,
	StatementSubscription,
} from '@freedi/shared-types';
import { subscriptionRef } from '../../classroomAccess';
import { ClassroomError } from '../../classroomErrors';
import { needsGameRef } from '../engine/gameRef';
import { isLive } from '../engine/live';
import { mixKeyOf } from '../seams/resolve';
import { dealClass, seatOne } from './seatPlan';
import type { SeatContext } from './seatPlan';
import { readSeats, readStudents, writeSeats } from './seatStore';
import type { Seats } from './seatStore';

/**
 * Seats everybody who has no group. The first time that is the whole class, dealt at once;
 * later it is those who came in between, one by one, and nobody who sits is moved. So it may
 * run twice for one step, and again when the step closes.
 */

export interface SeatClassOptions {
	now: number;
	rng?: Rng;
	/** The teacher divides the class anew: every group is dealt again. */
	again?: boolean;
}

function seatOf(tables: readonly ClassTable[]): Map<string, string> {
	return new Map(
		tables.flatMap(({ tableId, memberUids }) =>
			memberUids.map((uid): [string, string] => [uid, tableId]),
		),
	);
}

/** The class may be divided again only at the step that divides it, and before any group writes. */
async function whyNotAgain(
	tx: Transaction,
	firestore: Firestore,
	{ game, tables }: Seats,
): Promise<NeedsRefusal | null> {
	if (!isLive(game)) return NEEDS_REFUSAL.notLive;
	if (game.plan.steps[game.stepIndex]?.type !== 'seating') return NEEDS_REFUSAL.notNow;
	if (tables.some((table) => table.writerUid)) return NEEDS_REFUSAL.groupsWrite;
	const proposals = await tx.get(
		firestore
			.collection(CLASS_GROUP_PROPOSALS_COLLECTION)
			.where('mainId', '==', game.mainId)
			.limit(1),
	);

	return proposals.empty ? null : NEEDS_REFUSAL.groupsWrite;
}

/** Points each student's subscription at their table; a phone follows it. */
function followSeats(
	tx: Transaction,
	firestore: Firestore,
	mainId: string,
	students: readonly StatementSubscription[],
	{ seats, lateStep, now }: { seats: Map<string, string>; lateStep?: string; now: number },
): void {
	for (const { userId, tableId } of students) {
		const seat = seats.get(userId);
		if (!seat || seat === tableId) continue;
		tx.update(subscriptionRef(firestore, mainId, userId), {
			tableId: seat,
			lastUpdate: now,
			...(lateStep ? { joinedStepKey: lateStep } : {}),
		});
	}
}

/** Null when everybody sits, else why it was not divided again. */
export async function seatClass(
	firestore: Firestore,
	{ mainId, plan }: Pick<ClassNeedsGame, 'mainId' | 'plan'>,
	{ now, rng = Math.random, again = false }: SeatClassOptions,
): Promise<NeedsRefusal | null> {
	const mixKey = mixKeyOf({ plan });
	const ctx: SeatContext = { mainId, size: plan.rules.tableSize, now, rng };
	const refusal = await firestore.runTransaction(async (tx): Promise<NeedsRefusal | null> => {
		const [seats, students] = await Promise.all([
			readSeats(tx, firestore, mainId),
			readStudents(tx, firestore, mainId),
		]);
		const { game, tables } = seats;
		if (again) {
			const closed = await whyNotAgain(tx, firestore, seats);
			if (closed) return closed;
		}
		const deal = again || tables.length === 0;
		const seated = seatOf(tables);
		const waiting = students.map(({ userId }) => userId).filter((uid) => deal || !seated.has(uid));
		if (waiting.length === 0 && game.groups.length === tables.length) return null;
		const buckets = await mixKey.bucketsOf(firestore, mainId, students, (...refs) =>
			tx.getAll(...refs),
		);
		const next = deal
			? dealClass(waiting, buckets, mixKey.bucketOrder, ctx)
			: waiting.reduce(
					(at, uid) => seatOne(at, uid, buckets, mixKey.bucketOrder, ctx).tables,
					tables,
				);
		writeSeats(tx, firestore, seats, next, now);
		followSeats(tx, firestore, mainId, students, {
			seats: seatOf(next),
			lateStep: deal ? undefined : game.plan.steps[game.stepIndex]?.key,
			now,
		});

		return null;
	});
	if (!refusal) await mixKey.afterSeating(firestore, mainId, now);

	return refusal;
}

/** The teacher's "divide again": new groups for everybody, while nobody has written in one. */
export async function seatAgain(
	firestore: Firestore,
	mainId: string,
	now: number,
): Promise<ClassNeedsResponse> {
	const game = (await needsGameRef(firestore, mainId).get()).data() as ClassNeedsGame | undefined;
	if (!game) throw new ClassroomError('not-found', 'Game not found');
	const refusal = await seatClass(firestore, game, { now, again: true });

	return refusal ? { ok: false, reason: refusal } : { ok: true, seq: game.seq };
}
