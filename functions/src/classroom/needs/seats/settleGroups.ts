import { seatLate } from '@freedi/shared-types';
import type { ClassTable } from '@freedi/shared-types';
import { dealClass, freeName, renumbered, seatAt } from './seatPlan';
import type { Buckets, SeatContext } from './seatPlan';

/**
 * Pure: the end of the dividing step in a game where students open the groups. Nobody stays
 * alone unless the class has one student: groups of one dissolve, those without a group fill
 * the free places, two or more who are still left make groups of their own, and one joins the
 * smallest group as one more.
 */

export interface SettleInput {
	tables: readonly ClassTable[];
	/** Every student of the class. */
	uids: readonly string[];
	buckets: Buckets;
	order: readonly string[];
	/** Off once a group has written: its proposal keeps it. */
	dissolve: boolean;
}

/** Today's latecomer rule among these groups, or null when there is none. */
function joinOne(
	tables: readonly ClassTable[],
	among: readonly ClassTable[],
	uid: string,
	{ buckets, order }: SettleInput,
	now: number,
): ClassTable[] | null {
	const last = order[order.length - 1] ?? '';
	const bucketOf = (member: string): string => buckets.get(member)?.bucket ?? last;
	const n = seatLate(
		among.map((table) => ({ n: table.n, buckets: table.memberUids.map(bucketOf) })),
		bucketOf(uid),
	);

	return n === null
		? null
		: tables.map((table) => (table.n === n ? seatAt(table, uid, now) : table));
}

const smallest = (tables: readonly ClassTable[]): ClassTable[] => {
	const size = Math.min(...tables.map(({ memberUids }) => memberUids.length));

	return tables.filter(({ memberUids }) => memberUids.length === size);
};

/** New groups for those who are left, numbered and named after the ones that are there. */
function dealRest(
	tables: readonly ClassTable[],
	uids: readonly string[],
	{ buckets, order }: SettleInput,
	ctx: SeatContext,
): ClassTable[] {
	return dealClass(uids, buckets, order, ctx).reduce<ClassTable[]>(
		(all, table) => [...all, renumbered(table, all, freeName(all, ctx.rng), ctx.mainId)],
		[...tables],
	);
}

export function settleGroups(input: SettleInput, ctx: SeatContext): ClassTable[] {
	const { uids, dissolve } = input;
	const smallestKept = dissolve ? 2 : 1;
	let tables = input.tables.filter(({ memberUids }) => memberUids.length >= smallestKept);
	const seated = new Set(tables.flatMap(({ memberUids }) => memberUids));
	const waiting = uids.filter((uid) => !seated.has(uid));
	// Nobody opened a group that stays: the computer divides the whole class, as ever.
	if (tables.length === 0) return dealClass(uids, input.buckets, input.order, ctx);
	while (waiting.length > 0) {
		const free = tables.filter(({ memberUids }) => memberUids.length < ctx.size);
		const next = joinOne(tables, free, waiting[0], input, ctx.now);
		if (!next) break;
		tables = next;
		waiting.shift();
	}
	if (waiting.length === 1) {
		return joinOne(tables, smallest(tables), waiting[0], input, ctx.now) ?? tables;
	}

	return waiting.length > 1 ? dealRest(tables, waiting, input, ctx) : tables;
}
