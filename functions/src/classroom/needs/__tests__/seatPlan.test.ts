import type { ClassTable } from '@freedi/shared-types';
import { dealClass } from '../seats/seatPlan';

const SIDES = ['a', 'b', 'c'];
const DEALS = 900;
const GROUPS = 4;
const SIZE = 3;

/** A small seeded generator (mulberry32), so the counts below are the same in every run. */
function seededRng(seed: number): () => number {
	let state = seed;

	return () => {
		state = (state + 0x6d2b79f5) | 0;
		let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
		mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;

		return ((mixed ^ (mixed >>> 14)) >>> 0) / 2 ** 32;
	};
}

describe('dealing the class', () => {
	const uids = Array.from({ length: GROUPS * SIZE }, (_, i) => `u${i}`);
	const deals = (
		sideOf: (i: number) => string,
	): { tables: ClassTable[]; side: Map<string, string> }[] => {
		const side = new Map(uids.map((uid, i) => [uid, sideOf(i)]));
		const buckets = new Map([...side].map(([uid, bucket]) => [uid, { bucket }]));
		const rng = seededRng(7);

		return Array.from({ length: DEALS }, () => ({
			tables: dealClass(uids, buckets, SIDES, { mainId: 'm', size: SIZE, now: 1, rng }),
			side,
		}));
	};

	it('the place in the speaking order does not tell the side', () => {
		const first = { a: 0, b: 0, c: 0 } as Record<string, number>;
		for (const { tables, side } of deals((i) => SIDES[i % SIDES.length])) {
			for (const { memberUids } of tables) first[side.get(memberUids[0]) ?? ''] += 1;
		}
		const fair = (DEALS * GROUPS) / SIDES.length;
		for (const side of SIDES) expect(Math.abs(first[side] - fair)).toBeLessThan(fair * 0.1);
	});

	it('nor does the number of the group, when only one student chose a side', () => {
		const at = Array.from({ length: GROUPS }, () => 0);
		for (const { tables, side } of deals((i) => (i === 0 ? 'a' : 'c'))) {
			tables.forEach(({ memberUids }, n) => {
				if (memberUids.some((uid) => side.get(uid) === 'a')) at[n] += 1;
			});
		}
		const fair = DEALS / GROUPS;
		for (const count of at) expect(Math.abs(count - fair)).toBeLessThan(fair * 0.2);
	});

	it('numbers the groups from one, in order', () => {
		const [{ tables }] = deals(() => 'a');
		expect(tables.map(({ n }) => n)).toEqual([1, 2, 3, 4]);
		expect(tables.map(({ tableId }) => tableId)).toEqual(['m--1', 'm--2', 'm--3', 'm--4']);
	});
});
