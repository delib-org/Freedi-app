import { tableAssignmentLeadOf } from '../models/tableAssignment/tableAssignmentModel';

const card = (uid: string, registeredAt: number, canLeadTable?: boolean) => ({
	uid,
	registeredAt,
	...(canLeadTable === undefined ? {} : { canLeadTable }),
});

describe('tableAssignmentLeadOf', () => {
	it('is nobody when no member volunteered', () => {
		expect(tableAssignmentLeadOf([card('a', 1), card('b', 2, false)])).toBeUndefined();
		expect(tableAssignmentLeadOf([])).toBeUndefined();
	});

	it('is the earliest-registered volunteer', () => {
		const lead = tableAssignmentLeadOf([card('a', 30, true), card('b', 10, true), card('c', 5)]);

		expect(lead?.uid).toBe('b');
	});

	it('breaks a tie of time by uid, whatever the order of the members', () => {
		const first = tableAssignmentLeadOf([card('z', 10, true), card('a', 10, true)]);
		const second = tableAssignmentLeadOf([card('a', 10, true), card('z', 10, true)]);

		expect(first?.uid).toBe('a');
		expect(second?.uid).toBe('a');
	});
});
