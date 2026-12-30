import type { Firestore, Transaction } from 'firebase-admin/firestore';
import {
	CLASS_GROUP_PROPOSALS_COLLECTION,
	GROUPS_BY,
	NEEDS_REFUSAL,
	opensGroups,
} from '@freedi/shared-types';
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
import { paceOfLatecomers } from './latePace';
import { dealClass, seatOne } from './seatPlan';
import type { SeatContext } from './seatPlan';
import { readSeats, readStudents, writeSeats } from './seatStore';
import { settleGroups } from './settleGroups';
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

/** A group took the pen or wrote: who sits where is part of what it wrote. */
export async function groupsWrote(
	tx: Transaction,
	firestore: Firestore,
	{ game, tables }: Seats,
): Promise<boolean> {
	if (tables.some((table) => table.writerUid)) return true;
	const proposals = await tx.get(
		firestore
			.collection(CLASS_GROUP_PROPOSALS_COLLECTION)
			.where('mainId', '==', game.mainId)
			.limit(1),
	);

	return !proposals.empty;
}

/** The class may be divided again only at the step that divides it, and before any group writes. */
async function whyNotAgain(
	tx: Transaction,
	firestore: Firestore,
	seats: Seats,
): Promise<NeedsRefusal | null> {
	const { game } = seats;
	if (!isLive(game)) return NEEDS_REFUSAL.notLive;
	if (game.plan.steps[game.stepIndex]?.type !== 'seating') return NEEDS_REFUSAL.notNow;

	return (await groupsWrote(tx, firestore, seats)) ? NEEDS_REFUSAL.groupsWrite : null;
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

/**
 * "Divide again" in a game where students open the groups hands the division to the computer
 * for good: the game's plan says so from now on.
 */
function handedToComputer(tx: Transaction, firestore: Firestore, seats: Seats): Seats {
	const { game } = seats;
	if (!opensGroups(game.plan)) return seats;
	const plan = { ...game.plan, rules: { ...game.plan.rules, groupsBy: GROUPS_BY.computer } };
	tx.update(needsGameRef(firestore, game.mainId), { plan });

	return { ...seats, game: { ...game, plan } };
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
		const [read, students] = await Promise.all([
			readSeats(tx, firestore, mainId),
			readStudents(tx, firestore, mainId),
		]);
		if (again) {
			const closed = await whyNotAgain(tx, firestore, read);
			if (closed) return closed;
		}
		// Who divides is read from the game as it is now: she may just have handed it over.
		const opened = !again && opensGroups(read.game.plan);
		const wrote = opened && (await groupsWrote(tx, firestore, read));
		const { game, tables } = read;
		const deal = again || tables.length === 0;
		const seated = seatOf(tables);
		const uids = students.map(({ userId }) => userId);
		// A class of one keeps its group of one.
		const dissolve = opened && !wrote && uids.length > 1;
		const waiting = uids.filter((uid) => deal || !seated.has(uid));
		const lonely = dissolve && tables.some(({ memberUids }) => memberUids.length < 2);
		if (waiting.length === 0 && !lonely && game.groups.length === tables.length) return null;
		const buckets = await mixKey.bucketsOf(firestore, mainId, students, (...refs) =>
			tx.getAll(...refs),
		);
		const next = opened
			? settleGroups({ tables, uids, buckets, order: mixKey.bucketOrder, dissolve }, ctx)
			: deal
				? dealClass(waiting, buckets, mixKey.bucketOrder, ctx)
				: waiting.reduce(
						(at, uid) => seatOne(at, uid, buckets, mixKey.bucketOrder, ctx).tables,
						tables,
					);
		const seats = again ? handedToComputer(tx, firestore, read) : read;
		writeSeats(tx, firestore, seats, paceOfLatecomers(game, tables, next, now), now);
		followSeats(tx, firestore, mainId, students, {
			seats: seatOf(next),
			lateStep: deal || opened ? undefined : game.plan.steps[game.stepIndex]?.key,
			now,
		});

		return null;
	});
	if (!refusal) await mixKey.afterSeating(firestore, mainId, now);

	return refusal;
}

/** Entering the dividing step again (a back move): every group that is there gets its code. */
export async function codeGroups(firestore: Firestore, mainId: string, now: number): Promise<void> {
	await firestore.runTransaction(async (tx) => {
		const seats = await readSeats(tx, firestore, mainId);
		const lacks = seats.tables.some(
			({ memberUids, groupCode }) => memberUids.length > 0 !== Boolean(groupCode),
		);
		if (lacks) writeSeats(tx, firestore, seats, seats.tables, now);
	});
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
