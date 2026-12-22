import { comparisonRows, dealComparisons } from '../models/classroom/needs';
import type { DealProposal, DealStudent } from '../models/classroom/needs';
import { seededRng } from './helpers/seededRng';

const finalsOf = (g: number): DealProposal[] =>
	Array.from({ length: g }, (_, i) => ({ key: `k${i}`, tableId: `t${i}` }));

/** `perGroup` students at each of `g` groups. */
function studentsOf(g: number, perGroup: number): DealStudent[] {
	return Array.from({ length: g * perGroup }, (_, i) => ({ uid: `s${i}`, tableId: `t${i % g}` }));
}

function appearances(sets: { keys: string[] }[], finals: DealProposal[]): number[] {
	return finals.map((f) => sets.filter((s) => s.keys.includes(f.key)).length);
}

describe('needs dealing', () => {
	it.each([0, 1])('%i final proposals: no deal', (g) => {
		expect(dealComparisons(studentsOf(3, 3), finalsOf(g), seededRng(1))).toEqual({
			ok: false,
			reason: 'too-few',
		});
	});

	it('exactly 2 groups: each student compares the other group’s one', () => {
		const result = dealComparisons(studentsOf(2, 3), finalsOf(2), seededRng(2));
		if (!result.ok) throw new Error('expected a deal');
		expect(result.dealt).toBe(1);
		for (const set of result.sets) expect(set.keys).toHaveLength(1);
	});

	it('exactly 3 groups: each student compares the two others', () => {
		const result = dealComparisons(studentsOf(3, 3), finalsOf(3), seededRng(2));
		if (!result.ok) throw new Error('expected a deal');
		expect(result.dealt).toBe(2);
		for (const set of result.sets) {
			expect(set.keys).toHaveLength(2);
			expect(new Set(set.keys).size).toBe(2);
		}
	});

	it('4 groups: three each, none their own', () => {
		const students = studentsOf(4, 3);
		const result = dealComparisons(students, finalsOf(4), seededRng(3));
		if (!result.ok) throw new Error('expected a deal');
		expect(result.dealt).toBe(3);
		for (const set of result.sets) {
			const own = students.find((s) => s.uid === set.uid)!.tableId;
			expect(set.keys).toHaveLength(3);
			expect(set.keys).not.toContain(`k${own!.slice(1)}`);
		}
	});

	it('10 groups, 30 students: three each, none their own, appearances level within 2', () => {
		const students = studentsOf(10, 3);
		const finals = finalsOf(10);
		for (let seed = 1; seed <= 40; seed++) {
			const result = dealComparisons(students, finals, seededRng(seed));
			if (!result.ok) throw new Error('expected a deal');
			expect(result.sets).toHaveLength(30);
			for (const set of result.sets) {
				const own = students.find((s) => s.uid === set.uid)!.tableId!.slice(1);
				expect(set.keys).toHaveLength(3);
				expect(new Set(set.keys).size).toBe(3);
				expect(set.keys).not.toContain(`k${own}`);
			}
			const counts = appearances(result.sets, finals);
			expect(Math.max(...counts) - Math.min(...counts)).toBeLessThanOrEqual(2);
			expect(counts.reduce((a, b) => a + b, 0)).toBe(90);
		}
	});

	it('a dealtCount of 2 deals two', () => {
		const result = dealComparisons(studentsOf(5, 2), finalsOf(5), seededRng(1), { dealtCount: 2 });
		if (!result.ok) throw new Error('expected a deal');
		expect(result.sets.every((s) => s.keys.length === 2)).toBe(true);
	});

	it('a student with no group, or whose group sent nothing, may get any proposal', () => {
		const students: DealStudent[] = [
			{ uid: 'loose', tableId: null },
			{ uid: 'silent', tableId: 'tNeverSent' },
			...studentsOf(4, 1),
		];
		const result = dealComparisons(students, finalsOf(4), seededRng(8));
		if (!result.ok) throw new Error('expected a deal');
		expect(result.sets.find((s) => s.uid === 'loose')!.keys).toHaveLength(3);
		expect(result.sets.find((s) => s.uid === 'silent')!.keys).toHaveLength(3);
	});

	it('a student moved to another group is judged against the group at the moment of the deal', () => {
		const finals = finalsOf(4);
		const before = dealComparisons([{ uid: 'm', tableId: 't0' }], finals, seededRng(1));
		const after = dealComparisons([{ uid: 'm', tableId: 't1' }], finals, seededRng(1));
		if (!before.ok || !after.ok) throw new Error('expected deals');
		expect(before.sets[0].keys).not.toContain('k0');
		expect(after.sets[0].keys).not.toContain('k1');
	});

	it('a latecomer is dealt the least-dealt proposals first, given the class counts', () => {
		const finals = finalsOf(5);
		const result = dealComparisons([{ uid: 'late', tableId: 't0' }], finals, seededRng(1), {
			appearances: { k0: 0, k1: 9, k2: 9, k3: 0, k4: 1 },
		});
		if (!result.ok) throw new Error('expected a deal');
		// Eligible: k1..k4 (not its own k0). Least dealt: k3 (0), k4 (1), then a tie of k1 and k2 (9).
		expect(result.sets[0].keys.slice(0, 2).sort()).toEqual(['k3', 'k4']);
		expect(result.sets[0].keys).toHaveLength(3);
	});

	it('is deterministic for a seed, and keeps the order of the students it was given', () => {
		const students = studentsOf(6, 3);
		const run = (seed: number): string =>
			JSON.stringify(dealComparisons(students, finalsOf(6), seededRng(seed)));
		expect(run(4)).toBe(run(4));
		const result = dealComparisons(students, finalsOf(6), seededRng(4));
		if (!result.ok) throw new Error('expected a deal');
		expect(result.sets.map((s) => s.uid)).toEqual(students.map((s) => s.uid));
	});

	it('a group of one student plays like any other', () => {
		const students: DealStudent[] = [{ uid: 'solo', tableId: 't0' }, ...studentsOf(3, 3).slice(3)];
		expect(dealComparisons(students, finalsOf(4), seededRng(1)).ok).toBe(true);
	});

	describe('comparisonRows', () => {
		const needs = [
			{ needId: 'n1', points: 4 },
			{ needId: 'n2', points: 9 },
			{ needId: 'n3', points: 9 },
			{ needId: 'n4', points: 1 },
		];

		it('own picks first, in order, then the highest-point needs, ties to the earlier need', () => {
			expect(comparisonRows(['n4'], needs, 3)).toEqual(['n4', 'n2', 'n3']);
			expect(comparisonRows(['n3', 'n1', 'n4'], needs, 3)).toEqual(['n3', 'n1', 'n4']);
		});

		it('no picks: the top three by points', () => {
			expect(comparisonRows([], needs, 3)).toEqual(['n2', 'n3', 'n1']);
		});

		it('drops unknown and repeated ids, and stops at picksCount', () => {
			expect(comparisonRows(['ghost', 'n1', 'n1', 'n2', 'n3'], needs, 2)).toEqual(['n1', 'n2']);
		});

		it('fewer needs than rows: all of them', () => {
			expect(comparisonRows([], needs.slice(0, 2), 3)).toEqual(['n2', 'n1']);
		});
	});
});
