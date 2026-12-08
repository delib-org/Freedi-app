import { assignTables } from '../assignTables';
import { splitByChosenTopic } from '../splitByTopic';
import type { Assignment, Participant } from '../types';
import { makeCrowd, makeTopics } from './crowd';

const TABLE_SIZE = 6;
const SEED = 11;
const TOLERANCE = 0.3;

function withVolunteers(crowd: Participant[], volunteerIds: ReadonlySet<string>): Participant[] {
	return crowd.map((p) => (volunteerIds.has(p.id) ? { ...p, canLead: true } : p));
}

function tablesWithALead(result: Assignment, crowd: readonly Participant[]): number {
	const volunteers = new Set(crowd.filter((p) => p.canLead).map((p) => p.id));

	return result.tables.filter((table) => table.memberIds.some((id) => volunteers.has(id))).length;
}

function crowdOf(n: number, topicCount: number, volunteers: number): Participant[] {
	const topics = makeTopics(topicCount);
	const crowd = makeCrowd({ n, topics, undeclared: 0.1, noPreference: 0.1, seed: SEED }).map(
		(p, i) => ({ ...p, id: `p${i}` }),
	);

	return withVolunteers(crowd, new Set(Array.from({ length: volunteers }, (_, i) => `p${i}`)));
}

describe('volunteers to lead a table (canLead)', () => {
	it('changes nothing when nobody volunteered: same seed, same room', () => {
		const topics = makeTopics(4);
		const crowd = crowdOf(40, 4, 0);
		const plain = crowd.map(({ canLead: _ignored, ...rest }) => rest);
		const a = assignTables(crowd, topics, { seed: SEED, tableSize: TABLE_SIZE });
		const b = assignTables(plain, topics, { seed: SEED, tableSize: TABLE_SIZE });

		expect(a.tables.map((t) => t.memberIds)).toEqual(b.tables.map((t) => t.memberIds));
	});

	it('gives as many tables a lead as there are volunteers (up to the tables), when nothing else is at stake', () => {
		const topics = makeTopics(1);
		const crowd = crowdOf(30, 1, 5).map((p) => ({ ...p, preferences: ['t0'], side: undefined }));
		const result = assignTables(crowd, topics, { seed: SEED, tableSize: TABLE_SIZE });

		expect(result.tables).toHaveLength(5);
		expect(tablesWithALead(result, crowd)).toBe(5);
	});

	it('never leaves a volunteer without a table', () => {
		const topics = makeTopics(3);
		const crowd = crowdOf(33, 3, 9);
		const result = assignTables(crowd, topics, { seed: SEED, tableSize: TABLE_SIZE });

		const seated = result.tables.flatMap((t) => t.memberIds);
		expect(new Set(seated).size).toBe(crowd.length);
	});

	it('does not give up a choice to cover a table', () => {
		const topics = makeTopics(2);
		// Three volunteers all want t0, which opens two tables: nobody may be pushed to t1 to lead it.
		const crowd: Participant[] = [
			...Array.from({ length: 10 }, (_, i) => ({
				id: `a${i}`,
				preferences: ['t0'],
				...(i < 3 ? { canLead: true } : {}),
			})),
			...Array.from({ length: 6 }, (_, i) => ({ id: `b${i}`, preferences: ['t1'] })),
		];
		const withLeads = assignTables(crowd, topics, { seed: SEED, tableSize: TABLE_SIZE });
		const without = assignTables(
			crowd.map(({ canLead: _ignored, ...rest }) => rest),
			topics,
			{ seed: SEED, tableSize: TABLE_SIZE },
		);

		expect(withLeads.metrics.preferences.score).toBe(without.metrics.preferences.score);
		expect(withLeads.metrics.preferences.byRank).toEqual(without.metrics.preferences.byRank);
		const plain = crowd.map(({ canLead: _ignored, ...rest }) => rest);
		expect(tablesWithALead(withLeads, crowd)).toBeGreaterThanOrEqual(
			tablesWithALead(without, crowd.map((p, i) => ({ ...p, canLead: plain[i] && i < 3 }))),
		);
	});

	it('keeps the room inside the balance tolerance whenever it was inside without volunteers', () => {
		for (let seed = 1; seed <= 6; seed++) {
			const topics = makeTopics(4);
			const crowd = makeCrowd({ n: 60, topics, undeclared: 0, noPreference: 0.1, seed }).map(
				(p, i) => ({ ...p, id: `p${i}`, ...(i % 4 === 0 ? { canLead: true } : {}) }),
			);
			const plain = crowd.map(({ canLead: _ignored, ...rest }) => rest);
			const options = { seed, tableSize: TABLE_SIZE, balanceTolerance: TOLERANCE };
			const base = assignTables(plain, topics, options);
			const withLeads = assignTables(crowd, topics, options);

			if (base.metrics.balance.withinTolerance) {
				expect(withLeads.metrics.balance.withinTolerance).toBe(true);
			}
			expect(withLeads.metrics.preferences.score).toBeGreaterThanOrEqual(
				base.metrics.preferences.score - 0,
			);
		}
	});

	it('is deterministic: the same seed gives the same room with volunteers', () => {
		const topics = makeTopics(3);
		const crowd = crowdOf(40, 3, 8);
		const a = assignTables(crowd, topics, { seed: SEED, tableSize: TABLE_SIZE });
		const b = assignTables(crowd, topics, { seed: SEED, tableSize: TABLE_SIZE });

		expect(a.tables.map((t) => t.memberIds)).toEqual(b.tables.map((t) => t.memberIds));
	});
});

describe('splitByChosenTopic with volunteers', () => {
	it('spreads the volunteers of a topic one per table', () => {
		const people: Participant[] = Array.from({ length: 21 }, (_, i) => ({
			id: `p${i}`,
			preferences: ['t0'],
			...(i < 3 ? { canLead: true } : {}),
		}));
		const split = splitByChosenTopic(people, ['t0'], { tableSize: 7, seed: SEED });

		expect(split.tables).toHaveLength(3);
		for (const table of split.tables) {
			expect(table.memberIds.filter((id) => Number(id.slice(1)) < 3)).toHaveLength(1);
		}
	});

	it('leaves table sizes as the split rule makes them', () => {
		const people: Participant[] = Array.from({ length: 15 }, (_, i) => ({
			id: `p${i}`,
			preferences: ['t0'],
			...(i < 2 ? { canLead: true } : {}),
		}));
		const split = splitByChosenTopic(people, ['t0'], { tableSize: 7, seed: SEED });

		expect(split.tables.map((t) => t.memberIds.length).sort()).toEqual([5, 5, 5]);
	});

	it('seats everyone even with more volunteers than tables', () => {
		const people: Participant[] = Array.from({ length: 14 }, (_, i) => ({
			id: `p${i}`,
			preferences: ['t0'],
			canLead: true,
		}));
		const split = splitByChosenTopic(people, ['t0'], { tableSize: 7, seed: SEED });

		expect(split.tables.flatMap((t) => t.memberIds)).toHaveLength(14);
	});
});
