import {
	finishedFirstSet,
	gaveOneFace,
	handOutClass,
	handOutSet,
	isRatingFace,
	minRatingsOf,
	missingCounts,
	rateBatchOf,
} from '../models/classroom/needs';
import type { ClassHandStudent, RateProposal, StudentRatings } from '../models/classroom/needs';
import { seededRng } from './helpers/seededRng';

const proposalsOf = (groups: number): RateProposal[] =>
	Array.from({ length: groups }, (_, i) => ({ key: `k${i}`, tableId: `t${i}` }));

const none: ReadonlySet<string> = new Set();

describe('the five faces', () => {
	it.each([-1, -0.5, 0, 0.5, 1])('%d is a face', (value) => {
		expect(isRatingFace(value)).toBe(true);
	});

	it.each([0.25, 2, -2, Number.NaN, '1', null, undefined])('%p is not', (value) => {
		expect(isRatingFace(value)).toBe(false);
	});
});

describe('enough ratings to be ranked', () => {
	it.each([
		[31, 7],
		[30, 6],
		[16, 4],
		[15, 3],
		[4, 3],
		[0, 3],
	])('a class of %i needs %i', (students, expected) => {
		expect(minRatingsOf({}, students)).toBe(expected);
	});

	it('reads the plan’s own numbers', () => {
		expect(minRatingsOf({ minRatings: 2, minRatingsShare: 0.5 }, 10)).toBe(5);
		expect(rateBatchOf({})).toBe(5);
		expect(rateBatchOf({ rateBatch: 3 })).toBe(3);
	});
});

describe('handing out one set', () => {
	it('gives the least rated first', () => {
		const load = { k0: 9, k1: 2, k2: 7, k3: 0, k4: 5, k5: 1 };
		const { keys, left } = handOutSet(
			{ proposals: proposalsOf(6), tableId: null, seen: none, load, count: 3 },
			seededRng(1),
		);
		expect(keys).toEqual(['k3', 'k5', 'k1']);
		expect(left).toBe(3);
	});

	it('never gives the student’s own group’s proposal, however little it was rated', () => {
		for (let seed = 1; seed <= 50; seed++) {
			const { keys } = handOutSet(
				{
					proposals: proposalsOf(6),
					tableId: 't2',
					seen: none,
					load: { k0: 5, k1: 5, k3: 5, k4: 5, k5: 5 },
					count: 5,
				},
				seededRng(seed),
			);
			expect(keys).toHaveLength(5);
			expect(keys).not.toContain('k2');
		}
	});

	it('gives nothing the student holds or rated already', () => {
		const { keys, left } = handOutSet(
			{
				proposals: proposalsOf(6),
				tableId: 't0',
				seen: new Set(['k1', 'k2', 'k3']),
				load: {},
				count: 5,
			},
			seededRng(3),
		);
		expect([...keys].sort()).toEqual(['k4', 'k5']);
		expect(left).toBe(0);
	});

	it('a text that changed has a new key: who rated the old one gets the new one', () => {
		const proposals = [{ key: 'k0-new', tableId: 't0' }, ...proposalsOf(4).slice(1)];
		const { keys } = handOutSet(
			{
				proposals,
				tableId: null,
				seen: new Set(['k0', 'k1', 'k2', 'k3']),
				load: { k1: 8, k2: 8, k3: 8 },
				count: 5,
			},
			seededRng(4),
		);
		expect(keys).toEqual(['k0-new']);
	});

	it('breaks ties by chance, not by order', () => {
		const first = new Set<string>();
		for (let seed = 1; seed <= 60; seed++) {
			const { keys } = handOutSet(
				{ proposals: proposalsOf(8), tableId: null, seen: none, load: {}, count: 1 },
				seededRng(seed),
			);
			first.add(keys[0]);
		}
		expect(first.size).toBeGreaterThan(4);
	});

	it('gives all the others when the class has fewer than a set', () => {
		const { keys, left } = handOutSet(
			{ proposals: proposalsOf(3), tableId: 't1', seen: none, load: {}, count: 5 },
			seededRng(5),
		);
		expect([...keys].sort()).toEqual(['k0', 'k2']);
		expect(left).toBe(0);
	});

	it('gives nothing for a count of zero', () => {
		expect(
			handOutSet(
				{ proposals: proposalsOf(3), tableId: null, seen: none, load: {}, count: 0 },
				seededRng(6),
			),
		).toEqual({ keys: [], left: 3 });
	});
});

describe('handing out to the whole class', () => {
	const students = (groups: number, perGroup: number): ClassHandStudent[] =>
		Array.from({ length: groups * perGroup }, (_, i) => ({
			uid: `s${i}`,
			tableId: `t${i % groups}`,
			seen: none,
			count: 5,
		}));

	it('30 students, 15 proposals: five each, none their own, every proposal about ten times', () => {
		for (let seed = 1; seed <= 40; seed++) {
			const all = students(15, 2);
			const { sets, load } = handOutClass(all, proposalsOf(15), {}, seededRng(seed));
			for (const { uid, tableId } of all) {
				const keys = sets.get(uid)?.keys ?? [];
				expect(new Set(keys).size).toBe(5);
				expect(keys).not.toContain(`k${tableId?.slice(1)}`);
				expect(sets.get(uid)?.left).toBe(9);
			}
			const counts = Object.values(load);
			expect(counts.reduce((sum, count) => sum + count, 0)).toBe(150);
			expect(Math.max(...counts) - Math.min(...counts)).toBeLessThanOrEqual(2);
		}
	});

	it('starts from the ratings a proposal already has, so a new text catches up first', () => {
		const start = Object.fromEntries(proposalsOf(15).map(({ key }) => [key, 10]));
		start.k7 = 0;
		const all = students(15, 2);
		const { sets } = handOutClass(all, proposalsOf(15), start, seededRng(9));
		const got = all.filter(({ uid }) => sets.get(uid)?.keys.includes('k7'));
		// Everyone but its own group, until it has as many as the others.
		expect(got.length).toBeGreaterThanOrEqual(10);
		expect(got.some(({ tableId }) => tableId === 't7')).toBe(false);
	});

	it('gives a student who still holds proposals only what fills the set', () => {
		const one: ClassHandStudent = {
			uid: 'a',
			tableId: 't0',
			seen: new Set(['k1', 'k2']),
			count: 3,
		};
		const { sets } = handOutClass([one], proposalsOf(15), {}, seededRng(2));
		expect(sets.get('a')?.keys).toHaveLength(3);
	});
});

describe('what the class marked as missing', () => {
	const proposal: RateProposal = { key: 'k1', tableId: 't1' };
	const rater = (uid: string, missing?: string, tableId = 't9'): StudentRatings => ({
		uid,
		tableId,
		ratings: { k1: 0.5 },
		...(missing ? { missing: { k1: missing } } : {}),
	});
	const needs = ['n1', 'n2', 'n3'];

	it('counts per need, without names, and leaves out what one student marked', () => {
		const students = [rater('a', 'n1'), rater('b', 'n1'), rater('c', 'n3'), rater('d')];
		expect(missingCounts(proposal, students, needs)).toEqual({
			counts: { n1: 2 },
			enough: true,
		});
	});

	it('shows nothing when fewer than three rated the proposal', () => {
		expect(missingCounts(proposal, [rater('a', 'n1'), rater('b', 'n1')], needs)).toEqual({
			counts: {},
			enough: false,
		});
	});

	it('does not count "it misses nothing", a need that is gone, or a mark without a face', () => {
		const students = [
			rater('a', 'none'),
			rater('b', 'n9'),
			rater('c', 'n2'),
			rater('e', 'n2'),
			{ uid: 'd', tableId: 't9', ratings: {}, missing: { k1: 'n2' } },
		];
		expect(missingCounts(proposal, students, needs)).toEqual({ counts: { n2: 2 }, enough: true });
	});

	it('leaves out the group that wrote it, also a student who moved there after rating', () => {
		const students = [rater('a', 'n1'), rater('b', 'n1'), rater('c', 'n1', 't1')];
		expect(missingCounts(proposal, students, needs).enough).toBe(false);
	});
});

describe('the same face for everything', () => {
	it('is five faces or more, all the same', () => {
		expect(gaveOneFace([1, 1, 1, 1, 1])).toBe(true);
		expect(gaveOneFace([-1, -1, -1, -1, -1, -1])).toBe(true);
	});

	it('is not four of a kind, and not five with one other', () => {
		expect(gaveOneFace([1, 1, 1, 1])).toBe(false);
		expect(gaveOneFace([1, 1, 1, 1, 0.5])).toBe(false);
		expect(gaveOneFace([])).toBe(false);
	});
});

describe('the first set of a round', () => {
	const cards = [
		{ key: 'a', round: 1, set: 1 },
		{ key: 'b', round: 1, set: 1 },
		{ key: 'c', round: 1, set: 2 },
		{ key: 'd', round: 2, set: 3 },
	];

	it('is finished when each of its proposals has a face, whatever came after', () => {
		expect(finishedFirstSet(cards, { a: 1 }, 1)).toBe(false);
		expect(finishedFirstSet(cards, { a: 1, b: 0 }, 1)).toBe(true);
	});

	it('is counted again when the class rates again', () => {
		expect(finishedFirstSet(cards, { a: 1, b: 0, c: 1 }, 2)).toBe(false);
		expect(finishedFirstSet(cards, { d: -1 }, 2)).toBe(true);
	});

	it('is null for a student who holds nothing of the round', () => {
		expect(finishedFirstSet(cards, {}, 3)).toBeNull();
		expect(finishedFirstSet([], {}, 1)).toBeNull();
	});
});
