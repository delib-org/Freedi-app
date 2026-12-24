import {
	isTableAssignmentArrivalOpen,
	tableAssignmentHasArrival,
	tableAssignmentSeatingPool,
} from '../models/tableAssignment/tableAssignmentModel';

const people = [
	{ uid: 'a', arrivedAt: 10 },
	{ uid: 'b' },
	{ uid: 'c', arrivedAt: 50 },
];

describe('tableAssignmentSeatingPool', () => {
	it('seats everyone when arrival never opened (older sessions)', () => {
		expect(tableAssignmentSeatingPool({ status: 'published' }, people)).toHaveLength(3);
		expect(tableAssignmentSeatingPool({ status: 'registrationOpen' }, people)).toHaveLength(3);
	});

	it('seats only the people who arrived once arrival opened', () => {
		const pool = tableAssignmentSeatingPool(
			{ status: 'registrationOpen', arrivalOpenedAt: 5 },
			people,
		);

		expect(pool.map((p) => p.uid)).toEqual(['a', 'c']);
	});

	it('freezes at the press while the ranked preview is open, then takes later arrivals again', () => {
		const closed = { status: 'registrationClosed', arrivalOpenedAt: 5, arrangedAt: 20 } as const;

		expect(tableAssignmentSeatingPool(closed, people).map((p) => p.uid)).toEqual(['a']);
		expect(
			tableAssignmentSeatingPool({ ...closed, status: 'published' }, people).map((p) => p.uid),
		).toEqual(['a', 'c']);
	});
});

describe('arrival flags', () => {
	it('only ranked and split sessions have an arrival (D12)', () => {
		expect(tableAssignmentHasArrival({ mode: 'ranked' })).toBe(true);
		expect(tableAssignmentHasArrival({ mode: 'direct', splitByTopic: true })).toBe(true);
		expect(tableAssignmentHasArrival({ mode: 'direct' })).toBe(false);
	});

	it('is open from the press until registration closes', () => {
		const base = { mode: 'ranked', status: 'registrationOpen' } as const;

		expect(isTableAssignmentArrivalOpen(base)).toBe(false);
		expect(isTableAssignmentArrivalOpen({ ...base, arrivalOpenedAt: 1 })).toBe(true);
		expect(
			isTableAssignmentArrivalOpen({ ...base, status: 'registrationClosed', arrivalOpenedAt: 1 }),
		).toBe(false);
	});
});
