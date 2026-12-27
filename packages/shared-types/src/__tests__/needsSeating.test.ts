import {
	dealByBucket,
	seatLate,
	seatsLatecomers,
	shuffled,
	tableCountFor,
} from '../models/classroom/needs';
import type { BucketStudent, DealtTable } from '../models/classroom/needs';
import { randInt, seededRng } from './helpers/seededRng';

const ORDER = ['a', 'b', 'center'] as const;

function students(a: number, b: number, c: number, noBucket = 0): BucketStudent[] {
	const out: BucketStudent[] = [];
	for (let i = 0; i < a; i++) out.push({ uid: `a${i}`, bucket: 'a', strength: 100 - i });
	for (let i = 0; i < b; i++) out.push({ uid: `b${i}`, bucket: 'b', strength: i });
	for (let i = 0; i < c; i++) out.push({ uid: `c${i}`, bucket: 'center', strength: 50 });
	for (let i = 0; i < noBucket; i++) out.push({ uid: `n${i}` });

	return out;
}

const bucketOf = (list: BucketStudent[], uid: string): string =>
	list.find((s) => s.uid === uid)?.bucket ?? '';

function counts(tables: DealtTable[], list: BucketStudent[], bucket: string): number[] {
	return tables.map((t) => t.memberUids.filter((u) => bucketOf(list, u) === bucket).length);
}

const spread = (xs: number[]): number => Math.max(...xs) - Math.min(...xs);

describe('needs seating', () => {
	describe('tableCountFor', () => {
		it.each([
			[0, 3, 0],
			[1, 3, 1],
			[2, 3, 1],
			[3, 3, 1],
			[4, 3, 2],
			[9, 3, 3],
			[10, 3, 4],
			[29, 3, 10],
			[30, 3, 10],
			[31, 3, 11],
			[3, 2, 1],
			[21, 2, 10],
			[5, 7, 1],
		])('%i students at %i make %i tables', (count, size, expected) => {
			expect(tableCountFor(count, size)).toBe(expected);
		});
	});

	describe.each([9, 10, 29, 30, 31])('a class of %i at tables of 3', (count) => {
		const a = Math.floor(count * 0.4);
		const b = Math.floor(count * 0.4);
		const list = students(a, b, count - a - b);

		it('seats everyone once, at most 3 per table, sizes within one', () => {
			const tables = dealByBucket(list, 3, ORDER, seededRng(count));
			const uids = tables.flatMap((t) => t.memberUids);
			expect(uids).toHaveLength(count);
			expect(new Set(uids).size).toBe(count);
			const sizes = tables.map((t) => t.memberUids.length);
			expect(Math.max(...sizes)).toBeLessThanOrEqual(3);
			expect(Math.min(...sizes)).toBeGreaterThanOrEqual(2);
			expect(tables.map((t) => t.n)).toEqual(tables.map((_, i) => i + 1));
		});

		it('spreads every bucket over the tables, counts differing by at most one', () => {
			const tables = dealByBucket(list, 3, ORDER, seededRng(count + 1));
			for (const bucket of ORDER)
				expect(spread(counts(tables, list, bucket))).toBeLessThanOrEqual(1);
		});

		it('mixes the sides at every table that has two or more students', () => {
			const tables = dealByBucket(list, 3, ORDER, seededRng(count + 2));
			for (const t of tables) {
				const present = new Set(t.memberUids.map((u) => bucketOf(list, u)));
				expect(present.size).toBeGreaterThanOrEqual(2);
			}
		});
	});

	it('9 students (3, 3, 3) get one of each side at every table', () => {
		const list = students(3, 3, 3);
		for (const t of dealByBucket(list, 3, ORDER, seededRng(1))) {
			expect(t.memberUids.map((u) => bucketOf(list, u)).sort()).toEqual(['a', 'b', 'center']);
		}
	});

	it('10 students (4, 4, 2) leave no table without both sides', () => {
		const list = students(4, 4, 2);
		const tables = dealByBucket(list, 3, ORDER, seededRng(2));
		expect(tables.map((t) => t.memberUids.length).sort()).toEqual([2, 2, 3, 3]);
		for (const t of tables) {
			const sides = t.memberUids.map((u) => bucketOf(list, u));
			expect(sides).toContain('a');
			expect(sides).toContain('b');
		}
	});

	it('deals the most convinced of a bucket to different tables first', () => {
		const list: BucketStudent[] = [
			{ uid: 'strongLow', bucket: 'a', strength: 0 },
			{ uid: 'strongHigh', bucket: 'a', strength: 100 },
			{ uid: 'mild1', bucket: 'a', strength: 55 },
			{ uid: 'mild2', bucket: 'a', strength: 45 },
			{ uid: 'b1', bucket: 'b' },
			{ uid: 'b2', bucket: 'b' },
			{ uid: 'b3', bucket: 'b' },
			{ uid: 'b4', bucket: 'b' },
		];
		for (let seed = 1; seed <= 20; seed++) {
			const tables = dealByBucket(list, 4, ['a', 'b'], seededRng(seed));
			expect(tables).toHaveLength(2);
			const holder = (uid: string): number => tables.findIndex((t) => t.memberUids.includes(uid));
			expect(holder('strongLow')).not.toBe(holder('strongHigh'));
		}
	});

	it('students with no bucket, or an unknown one, are dealt last with the last bucket', () => {
		const list = [...students(3, 3, 0), { uid: 'x', bucket: 'ghost' }, { uid: 'y' }, { uid: 'z' }];
		const tables = dealByBucket(list, 3, ORDER, seededRng(4));
		const flat = tables.flatMap((t) => t.memberUids);
		expect(flat).toHaveLength(9);
		expect(new Set(flat).size).toBe(9);
		for (const t of tables) {
			const sides = t.memberUids.map((u) => bucketOf(list, u));
			expect(sides.filter((s) => s === 'a')).toHaveLength(1);
			expect(sides.filter((s) => s === 'b')).toHaveLength(1);
		}
	});

	it('is deterministic for a seed and changes with it', () => {
		const list = students(10, 10, 10);
		const same = (seed: number): string =>
			JSON.stringify(dealByBucket(list, 3, ORDER, seededRng(seed)));
		expect(same(5)).toBe(same(5));
		expect(same(5)).not.toBe(same(6));
	});

	it('counts a repeated uid once', () => {
		const tables = dealByBucket(
			[...students(2, 2, 0), { uid: 'a0', bucket: 'b' }],
			3,
			ORDER,
			seededRng(1),
		);
		expect(tables.flatMap((t) => t.memberUids).filter((u) => u === 'a0')).toHaveLength(1);
	});

	it('no students, no tables; one student, one table; no buckets, one shuffled deal', () => {
		expect(dealByBucket([], 3, ORDER, seededRng(1))).toEqual([]);
		expect(dealByBucket([{ uid: 'only' }], 3, ORDER, seededRng(1))).toEqual([
			{ n: 1, memberUids: ['only'] },
		]);
		const none = dealByBucket(
			[{ uid: 'p' }, { uid: 'q' }, { uid: 'r' }, { uid: 's' }],
			3,
			[],
			seededRng(1),
		);
		expect(none.flatMap((t) => t.memberUids).sort()).toEqual(['p', 'q', 'r', 's']);
	});

	it('works for any ordered list of buckets: roles', () => {
		const roles = ['health', 'defence', 'household'];
		const list: BucketStudent[] = Array.from({ length: 9 }, (_, i) => ({
			uid: `r${i}`,
			bucket: roles[i % 3],
		}));
		for (const t of dealByBucket(list, 3, roles, seededRng(7))) {
			expect(new Set(t.memberUids.map((u) => bucketOf(list, u))).size).toBe(3);
		}
	});

	it('property: any class size and bucket mix is seated once, mixed within one', () => {
		const rng = seededRng(2024);
		for (let round = 0; round < 60; round++) {
			const n = 2 + randInt(rng, 40);
			const list: BucketStudent[] = Array.from({ length: n }, (_, i) => ({
				uid: `s${i}`,
				bucket: ORDER[randInt(rng, 3)],
				strength: randInt(rng, 101),
			}));
			const size = 3 + randInt(rng, 4);
			const tables = dealByBucket(list, size, ORDER, rng);
			const flat = tables.flatMap((t) => t.memberUids);
			expect(flat.sort()).toEqual(list.map((s) => s.uid).sort());
			const sizes = tables.map((t) => t.memberUids.length);
			expect(spread(sizes)).toBeLessThanOrEqual(1);
			expect(Math.max(...sizes)).toBeLessThanOrEqual(size);
			for (const bucket of ORDER)
				expect(spread(counts(tables, list, bucket))).toBeLessThanOrEqual(1);
		}
	});

	it('shuffled keeps every item and does not touch the input', () => {
		const input = [1, 2, 3, 4, 5];
		const out = shuffled(input, seededRng(3));
		expect(out.sort()).toEqual(input);
		expect(input).toEqual([1, 2, 3, 4, 5]);
	});

	describe('seatLate', () => {
		const tables = [
			{ n: 1, buckets: ['a', 'b', 'center'] },
			{ n: 2, buckets: ['a', 'b'] },
			{ n: 3, buckets: ['a', 'center'] },
		];

		it('takes the smallest table that lacks the bucket', () => {
			expect(seatLate(tables, 'center')).toBe(2);
			expect(seatLate(tables, 'b')).toBe(3);
		});

		it('ties go to the lower table number', () => {
			expect(
				seatLate(
					[
						{ n: 4, buckets: ['a'] },
						{ n: 2, buckets: ['a'] },
						{ n: 3, buckets: ['a'] },
					],
					'b',
				),
			).toBe(2);
		});

		it('a smaller table that has the bucket loses to a bigger one that lacks it', () => {
			expect(
				seatLate(
					[
						{ n: 1, buckets: ['a'] },
						{ n: 2, buckets: ['b', 'b', 'b'] },
					],
					'a',
				),
			).toBe(2);
		});

		it('when every table has the bucket, the smallest table, ties by number', () => {
			expect(seatLate(tables, 'a')).toBe(2);
		});

		it('a table may go one over the setting: no size cap', () => {
			const full = [{ n: 1, buckets: ['a', 'b', 'a'] }];
			expect(seatLate(full, 'center')).toBe(1);
		});

		it('no tables: null', () => {
			expect(seatLate([], 'a')).toBeNull();
		});
	});
});

describe('seatsLatecomers', () => {
	const steps = ['waiting', 'opening', 'mixKeyInput', 'seating', 'needsInput', 'results'].map(
		(type) => ({ type }),
	);
	const at = (stepIndex: number, groups: number): boolean =>
		seatsLatecomers({
			plan: { steps },
			stepIndex,
			groups: Array.from({ length: groups }),
		} as unknown as Parameters<typeof seatsLatecomers>[0]);

	it('seats once the groups are set, or the class is past the step that sets them', () => {
		expect([0, 1, 2, 3, 4, 5].map((step) => at(step, 0))).toEqual([
			false,
			false,
			false,
			false,
			true,
			false,
		]);
		expect([0, 1, 2, 3, 4, 5].map((step) => at(step, 2))).toEqual([
			false,
			false,
			true,
			true,
			true,
			false,
		]);
	});
});
