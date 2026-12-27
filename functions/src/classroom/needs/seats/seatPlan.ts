import {
	GROUP_NAME_COUNT,
	classTableId,
	dealByBucket,
	seatLate,
	shuffled,
} from '@freedi/shared-types';
import type { ClassTable, GameGroup, Rng } from '@freedi/shared-types';
import { addMember } from '../../tableMembership';
import { newTable } from '../../assignTables';
import type { MixBucket } from '../seams/types';

/**
 * Pure: who sits where. Tables in, tables out; a table that did not change is the same object.
 * Nothing here writes a bucket on a table.
 */

export interface SeatContext {
	mainId: string;
	/** Students in a group, as the teacher set it. */
	size: number;
	now: number;
	rng: Rng;
}

export type Buckets = ReadonlyMap<string, MixBucket>;

const allNames = (): number[] => Array.from({ length: GROUP_NAME_COUNT }, (_, i) => i);

/**
 * The whole class at once: every group mixes the buckets and gets a name of its own.
 * The deal goes bucket by bucket, so its order would tell who chose what: the groups get their
 * numbers, and the members their turns to speak, by lot.
 */
export function dealClass(
	uids: readonly string[],
	buckets: Buckets,
	order: readonly string[],
	{ mainId, size, now, rng }: SeatContext,
): ClassTable[] {
	const students = uids.map((uid) => ({ uid, ...buckets.get(uid) }));
	const names = shuffled(allNames(), rng);

	return shuffled(dealByBucket(students, size, order, rng), rng).map(({ memberUids }, i) => ({
		...newTable(mainId, i + 1, shuffled(memberUids, rng), now),
		nameIndex: names[i % names.length],
	}));
}

export function freeName(tables: readonly ClassTable[], rng: Rng): number {
	const taken = new Set(tables.map((table) => table.nameIndex));
	const free = allNames().filter((name) => !taken.has(name));

	return shuffled(free.length > 0 ? free : allNames(), rng)[0];
}

const nextNumber = (tables: readonly ClassTable[]): number =>
	Math.max(0, ...tables.map((table) => table.n)) + 1;

/** A dealt table, after the tables that are there. */
export function renumbered(
	table: ClassTable,
	tables: readonly ClassTable[],
	nameIndex: number,
	mainId: string,
): ClassTable {
	const n = nextNumber(tables);

	return { ...table, n, tableId: classTableId(mainId, n), nameIndex };
}

/** A table for someone who fits in no group: one that everybody left, else a new one. */
export function openTable(
	tables: readonly ClassTable[],
	{ mainId, now, rng }: SeatContext,
): ClassTable {
	const empty = tables.find((table) => table.memberUids.length === 0);
	if (empty) return empty;
	const n = nextNumber(tables);

	return { ...newTable(mainId, n, [], now), nameIndex: freeName(tables, rng) };
}

/** Puts one student last at a table, and remembers when, for the speaking order. */
export function seatAt(table: ClassTable, uid: string, now: number): ClassTable {
	return { ...addMember(table, uid, now), seatedAt: { ...table.seatedAt, [uid]: now } };
}

/**
 * One student who comes after the deal (brief P5): the smallest group that lacks their bucket.
 * A group takes one over the seats setting and no more; when all are that full, a new group
 * opens, so a class that comes late one by one never ends in one huge group.
 */
export function seatOne(
	tables: readonly ClassTable[],
	uid: string,
	buckets: Buckets,
	order: readonly string[],
	ctx: SeatContext,
): { tables: ClassTable[]; tableId: string } {
	const last = order[order.length - 1] ?? '';
	const bucketOf = (member: string): string => buckets.get(member)?.bucket ?? last;
	const open = tables.filter(
		({ memberUids }) => memberUids.length > 0 && memberUids.length <= ctx.size,
	);
	const n = seatLate(
		open.map((table) => ({ n: table.n, buckets: table.memberUids.map(bucketOf) })),
		bucketOf(uid),
	);
	const target = open.find((table) => table.n === n) ?? openTable(tables, ctx);
	const seated = seatAt(target, uid, ctx.now);

	return {
		tables: [...tables.filter((table) => table.n !== seated.n), seated].sort((a, b) => a.n - b.n),
		tableId: classTableId(ctx.mainId, seated.n),
	};
}

/** What the game doc says of the groups: a place, a name and a size, never who. */
export function groupsOf(tables: readonly ClassTable[]): GameGroup[] {
	return tables.map(({ tableId, n, nameIndex, memberUids }) => ({
		tableId,
		n,
		nameIndex: nameIndex ?? (n - 1) % GROUP_NAME_COUNT,
		size: memberUids.length,
	}));
}
