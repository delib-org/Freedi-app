import { describe, expect, it } from 'vitest';
import { makeRosterEntry } from '../../__tests__/fixtures';
import { leadCoverage, leadNameOf, leadUidOf, onlyVolunteers, volunteerCount } from '../tableLeads';
import { tableLeadView } from '../myTable';

const roster = [
	makeRosterEntry('a', { registeredAt: 30, canLeadTable: true, fullName: 'Ada' }),
	makeRosterEntry('b', { registeredAt: 10, canLeadTable: true, fullName: 'Bo' }),
	makeRosterEntry('c', { registeredAt: 5, fullName: 'Cy' }),
];

describe('table leads', () => {
	it('is the earliest-registered volunteer among the table members only', () => {
		expect(leadUidOf(['a', 'b', 'c'], roster)).toBe('b');
		expect(leadUidOf(['a', 'c'], roster)).toBe('a');
		expect(leadNameOf(['a', 'c'], roster)).toBe('Ada');
	});

	it('is nobody when no member volunteered or the cards are not readable', () => {
		expect(leadUidOf(['c'], roster)).toBeUndefined();
		expect(leadNameOf(['x'], roster)).toBeUndefined();
	});

	it('counts volunteers and filters to them', () => {
		expect(volunteerCount(roster)).toBe(2);
		expect(onlyVolunteers(roster, true).map((p) => p.uid)).toEqual(['a', 'b']);
		expect(onlyVolunteers(roster, false)).toHaveLength(3);
	});

	it('counts the tables that have a lead', () => {
		const tables = [{ memberUids: ['a', 'c'] }, { memberUids: ['c'] }];

		expect(leadCoverage(tables, roster)).toEqual({ leads: 1, tables: 2 });
	});

	it('tells me I lead, or who does, from my own card when the roster lacks it', () => {
		const mine = { uid: 'z', registeredAt: 1, canLeadTable: true };

		expect(tableLeadView(['a', 'z'], 'z', roster, mine)).toEqual({ kind: 'self' });
		expect(tableLeadView(['a', 'b', 'z'], 'z', roster, { ...mine, registeredAt: 99 })).toEqual({
			kind: 'other',
			name: 'Bo',
		});
		expect(tableLeadView(['c'], 'z', roster)).toEqual({ kind: 'none' });
	});
});
