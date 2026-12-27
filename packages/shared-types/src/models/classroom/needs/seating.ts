/**
 * Needs game: seating by an ordered list of buckets (architecture 1.3, seam 1).
 *
 * This is the algorithm of `assignStudents` (functions/src/classroom/assignTables.ts)
 * with the three camp names replaced by bucket ids, so kind A deals by side and kind B
 * can deal by role. `assignStudents` itself is untouched; the current game uses it.
 * Buckets are read by the server only: nothing here is ever written to a table, a game
 * doc or a subscription (brief D20).
 */

import { opensGroups } from './gamePlan';
import { WORK_STATUS } from './needsGameModel';
import type { ClassNeedsGame } from './needsGameModel';

/** Random source in [0, 1); injected so tests are deterministic. */
export type Rng = () => number;

/** No deal leaves a table smaller than this, unless the class has one student. */
export const SMALLEST_DEALT_TABLE = 2;
/** Slider middle: students are ordered inside a bucket by distance from it. */
const SLIDER_MIDDLE = 50;

export interface BucketStudent {
	uid: string;
	/** Bucket from the mix key (side or role). Missing or unknown = dealt with the last bucket. */
	bucket?: string;
	/** 0..100 slider value; orders students inside a bucket, the most convinced first. */
	strength?: number;
}

export interface DealtTable {
	/** 1-based table number */
	n: number;
	memberUids: string[];
}

/**
 * Tables for `count` students at most `size` per table: ceil(count / size). One table
 * fewer is taken whenever the others would hold a lone student: a table above the size
 * is better than a student alone.
 */
export function tableCountFor(count: number, size: number): number {
	if (count <= 0) return 0;
	let tables = Math.ceil(count / Math.max(1, size));
	while (tables > 1 && Math.floor(count / tables) < SMALLEST_DEALT_TABLE) tables--;

	return tables;
}

export function shuffled<T>(items: readonly T[], rng: Rng): T[] {
	const out = [...items];
	for (let i = out.length - 1; i > 0; i--) {
		const j = Math.floor(rng() * (i + 1));
		[out[i], out[j]] = [out[j], out[i]];
	}

	return out;
}

/** Shuffle first (a re-seat gives a new plan), then the most convinced first, stably. */
function bucketOrder(students: BucketStudent[], rng: Rng): BucketStudent[] {
	const distance = (s: BucketStudent): number =>
		typeof s.strength === 'number' ? Math.abs(s.strength - SLIDER_MIDDLE) : 0;

	return shuffled(students, rng).sort((x, y) => distance(y) - distance(x));
}

/**
 * Deals students round-robin, bucket by bucket in `order`, carrying the deal index
 * across buckets: the first student of the second bucket lands on the first table that
 * got none of the first. Students with no bucket are spread last, with the last bucket
 * (the middle). Table sizes differ by at most one.
 */
export function dealByBucket(
	students: readonly BucketStudent[],
	size: number,
	order: readonly string[],
	rng: Rng,
): DealtTable[] {
	const unique = [...new Map(students.map((s) => [s.uid, s])).values()];
	const tableCount = tableCountFor(unique.length, size);
	if (tableCount === 0) return [];
	const known = new Set(order);
	const last = order.length - 1;
	const deck = order.flatMap((bucket, i) =>
		bucketOrder(
			unique.filter((s) =>
				i === last ? !s.bucket || !known.has(s.bucket) || s.bucket === bucket : s.bucket === bucket,
			),
			rng,
		),
	);
	const tables: string[][] = Array.from({ length: tableCount }, () => []);
	// With no buckets at all everybody is unkeyed: one shuffled deal.
	const cards = order.length === 0 ? bucketOrder(unique, rng) : deck;
	cards.forEach((student, i) => tables[i % tableCount].push(student.uid));

	return tables.map((memberUids, k) => ({ n: k + 1, memberUids }));
}

/** A table as the server knows it when a latecomer arrives: who sits there, by bucket. */
export interface LateSeatTable {
	n: number;
	/** The bucket of each member ('' = no bucket). Its length is the table's size. */
	buckets: readonly string[];
}

/**
 * The table number for a latecomer (brief P5): the smallest table that lacks their
 * bucket, ties by table number. When every table has the bucket, the smallest table.
 * No size cap: a latecomer may take a group one over the seats setting. Null = no tables.
 */
export function seatLate(tables: readonly LateSeatTable[], bucket: string): number | null {
	if (tables.length === 0) return null;
	const bySize = (a: LateSeatTable, b: LateSeatTable): number =>
		a.buckets.length - b.buckets.length || a.n - b.n;
	const lacking = tables.filter((t) => !t.buckets.includes(bucket));
	const pool = lacking.length > 0 ? lacking : tables;

	return [...pool].sort(bySize)[0].n;
}

/** Steps at which nobody is late: the groups are not needed there, or the game is over. */
const NOT_LATE_AT: readonly string[] = ['waiting', 'opening', 'results'];

/** The code that lets a phone into a group a student opened. */
export const GROUP_CODE_LENGTH = 4;
export const GROUP_CODE_PATTERN = /^\d{4}$/;

type Seating = Pick<
	ClassNeedsGame,
	'plan' | 'stepIndex' | 'groups' | 'sent' | 'groupsWrote' | 'work'
>;

/** Who sits where is part of what a group writes: from the first pen on, the groups are closed. */
export function groupsAreClosed({
	sent,
	groupsWrote,
}: Pick<Seating, 'sent' | 'groupsWrote'>): boolean {
	return groupsWrote === true || Object.keys(sent ?? {}).length > 0;
}

/**
 * Students who open groups are not late while they still do: up to the step that divides the
 * class (unless a group already began to write), and while the server closes that step.
 */
function stillOpening(game: Seating, seating: number): boolean {
	const { plan, stepIndex, work } = game;
	if (!opensGroups(plan)) return false;
	const isClosing =
		work?.status === WORK_STATUS.running && Boolean(work.closesSteps?.includes(seating));

	return isClosing || (stepIndex <= seating && !groupsAreClosed(game));
}

/**
 * True when a student without a group is a latecomer, seated on their own by the server:
 * the groups are set, or the class is past the step that sets them.
 */
export function seatsLatecomers(game: Seating): boolean {
	const step = game.plan.steps[game.stepIndex];
	if (!step || NOT_LATE_AT.includes(step.type)) return false;
	const seating = game.plan.steps.findIndex(({ type }) => type === 'seating');
	if (stillOpening(game, seating)) return false;

	return game.groups.length > 0 || (seating >= 0 && game.stepIndex > seating);
}
