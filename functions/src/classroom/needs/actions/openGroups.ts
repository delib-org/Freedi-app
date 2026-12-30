import { FieldValue } from 'firebase-admin/firestore';
import type { Firestore, Transaction } from 'firebase-admin/firestore';
import { GROUP_CODE_PATTERN, NEEDS_REFUSAL, isDue, opensGroups } from '@freedi/shared-types';
import type {
	ClassNeedsResponse,
	ClassTable,
	NeedsRefusal,
	Rng,
	StatementSubscription,
} from '@freedi/shared-types';
import { subscriptionRef } from '../../classroomAccess';
import { ClassroomError } from '../../classroomErrors';
import { isActiveStudent, isNamedStudent } from '../../studentName';
import { isLive } from '../engine/live';
import { groupsWrote } from '../seats/seatClass';
import { openTable, seatAt } from '../seats/seatPlan';
import { readSeats, readStudents, writeSeats } from '../seats/seatStore';
import type { Seats } from '../seats/seatStore';
import { without } from './moveStudent';

/**
 * Groups the students open: a new group, into one by its code, out. Each runs in one
 * transaction over the game and its tables, so two phones never take the last place. No answer
 * says anything of a side.
 */

export interface GroupPress {
	mainId: string;
	uid: string;
	now: number;
	rng?: Rng;
}

interface Opening {
	tx: Transaction;
	seats: Seats;
	/** The student's own group, if any. */
	mine: ClassTable | undefined;
}

/** The new tables and this student's table (null = none), or why not. Null = nothing to change. */
type Change = { tables: ClassTable[]; tableId: string | null } | { refusal: NeedsRefusal } | null;

async function whyClosed(
	tx: Transaction,
	firestore: Firestore,
	seats: Seats,
	now: number,
): Promise<NeedsRefusal | null> {
	const { game } = seats;
	if (!isLive(game)) return NEEDS_REFUSAL.notLive;
	const isDividing = game.plan.steps[game.stepIndex]?.type === 'seating';
	// The server's clock decides whether the step is still on, not the phone's.
	if (!opensGroups(game.plan) || !isDividing || isDue(game.clock, now)) return NEEDS_REFUSAL.notNow;

	return (await groupsWrote(tx, firestore, seats)) ? NEEDS_REFUSAL.groupsWrite : null;
}

async function press(
	firestore: Firestore,
	{ mainId, uid, now }: GroupPress,
	decide: (opening: Opening) => Change | Promise<Change>,
): Promise<ClassNeedsResponse> {
	const subRef = subscriptionRef(firestore, mainId, uid);

	return firestore.runTransaction(async (tx): Promise<ClassNeedsResponse> => {
		const [seats, subSnap] = await Promise.all([readSeats(tx, firestore, mainId), tx.get(subRef)]);
		const sub = subSnap.data() as StatementSubscription | undefined;
		if (!sub || !isActiveStudent(sub)) {
			throw new ClassroomError('permission-denied', 'Join the lesson first');
		}
		// Nobody without a name, and no phone whose seat moved, takes a place.
		if (!isNamedStudent(sub)) return { ok: false, reason: NEEDS_REFUSAL.noName };
		const refusal = await whyClosed(tx, firestore, seats, now);
		if (refusal) return { ok: false, reason: refusal };
		const mine = seats.tables.find(({ memberUids }) => memberUids.includes(uid));
		const change = await decide({ tx, seats, mine });
		if (change && 'refusal' in change) return { ok: false, reason: change.refusal };
		if (change) {
			// An emptied group is gone, and its code with it.
			const kept = change.tables.filter(({ memberUids }) => memberUids.length > 0);
			writeSeats(tx, firestore, seats, kept, now);
			tx.update(subRef, { tableId: change.tableId ?? FieldValue.delete(), lastUpdate: now });
		}

		return { ok: true, seq: seats.game.seq };
	});
}

export function openGroup(firestore: Firestore, who: GroupPress): Promise<ClassNeedsResponse> {
	const { mainId, uid, now, rng = Math.random } = who;

	return press(firestore, who, ({ seats: { game, tables }, mine }) => {
		if (mine) return null;
		const ctx = { mainId, size: game.plan.rules.tableSize, now, rng };
		const group = seatAt(openTable(tables, ctx), uid, now);

		return {
			tables: [...tables.filter((table) => table.n !== group.n), group],
			tableId: group.tableId,
		};
	});
}

/**
 * One more than the size may join, only the last student without a group, and only when no
 * group has a free place.
 */
async function isTheLastOne(
	firestore: Firestore,
	{ tx, seats: { game, tables }, mine }: Opening,
	target: ClassTable,
	uid: string,
): Promise<boolean> {
	const size = game.plan.rules.tableSize;
	if (mine || target.memberUids.length !== size) return false;
	if (tables.some(({ memberUids }) => memberUids.length < size)) return false;
	const seated = new Set(tables.flatMap(({ memberUids }) => memberUids));
	const students = await readStudents(tx, firestore, game.mainId);

	return students.every(({ userId }) => userId === uid || seated.has(userId));
}

export function joinGroup(
	firestore: Firestore,
	who: GroupPress,
	groupCode: unknown,
): Promise<ClassNeedsResponse> {
	const { uid, now } = who;
	const code = typeof groupCode === 'string' && GROUP_CODE_PATTERN.test(groupCode) ? groupCode : '';

	return press(firestore, who, async (opening) => {
		const { seats, mine } = opening;
		const target = code
			? seats.tables.find((table) => table.groupCode === code && table.memberUids.length > 0)
			: undefined;
		if (!target) return { refusal: NEEDS_REFUSAL.groupNotFound };
		if (target === mine) return null;
		const isFull = target.memberUids.length >= seats.game.plan.rules.tableSize;
		if (isFull && !(await isTheLastOne(firestore, opening, target, uid))) {
			return { refusal: NEEDS_REFUSAL.groupFull };
		}
		const tables = seats.tables.map((table) => {
			if (table === target) return seatAt(table, uid, now);

			return table === mine ? without(table, uid, now) : table;
		});

		return { tables, tableId: target.tableId };
	});
}

export function leaveGroup(firestore: Firestore, who: GroupPress): Promise<ClassNeedsResponse> {
	const { uid, now } = who;

	return press(firestore, who, ({ seats: { tables }, mine }) =>
		mine
			? {
					tables: tables.map((table) => (table === mine ? without(table, uid, now) : table)),
					tableId: null,
				}
			: null,
	);
}
