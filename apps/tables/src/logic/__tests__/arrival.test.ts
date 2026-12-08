import { describe, expect, it } from 'vitest';
import { makeRosterEntry } from '../../__tests__/fixtures';
import {
	applyRosterFilter,
	arrivalStageOf,
	hostPrimaryOf,
	parseRosterFilter,
	seatingPoolOf,
	usesArrival,
} from '../arrival';
import { participantStage } from '../participantStage';

const open = { mode: 'ranked', status: 'registrationOpen' } as const;

describe('arrivalStageOf', () => {
	it('is none for old choose-a-table sessions', () => {
		expect(arrivalStageOf({ mode: 'direct', status: 'registrationOpen' })).toBe('none');
	});

	it('goes not started, open, over', () => {
		expect(arrivalStageOf(open)).toBe('notStarted');
		expect(arrivalStageOf({ ...open, arrivalOpenedAt: 5 })).toBe('open');
		expect(arrivalStageOf({ ...open, status: 'registrationClosed', arrivalOpenedAt: 5 })).toBe(
			'over',
		);
		expect(usesArrival({ ...open, arrivalOpenedAt: 5 })).toBe(true);
		expect(usesArrival(open)).toBe(false);
	});
});

describe('the host primary action, one per stage', () => {
	it('opens arrival, then arranges', () => {
		expect(hostPrimaryOf(open)).toBe('openArrival');
		expect(hostPrimaryOf({ ...open, arrivalOpenedAt: 5 })).toBe('arrange');
		expect(hostPrimaryOf({ mode: 'direct', status: 'registrationOpen' })).toBe('close');
		expect(hostPrimaryOf({ ...open, status: 'published' })).toBe('end');
	});
});

describe('filters of Manage people', () => {
	const roster = [
		makeRosterEntry('a', { arrivedAt: 1, canLeadTable: true }),
		makeRosterEntry('b'),
		makeRosterEntry('c', { arrivedAt: 2 }),
	];

	it('splits the list by arrival and by volunteering', () => {
		expect(applyRosterFilter(roster, 'here').map((p) => p.uid)).toEqual(['a', 'c']);
		expect(applyRosterFilter(roster, 'notYet').map((p) => p.uid)).toEqual(['b']);
		expect(applyRosterFilter(roster, 'volunteered').map((p) => p.uid)).toEqual(['a']);
		expect(applyRosterFilter(roster, 'all')).toHaveLength(3);
	});

	it('reads an unknown filter as all', () => {
		expect(parseRosterFilter('notYet')).toBe('notYet');
		expect(parseRosterFilter('weird')).toBe('all');
		expect(parseRosterFilter(undefined)).toBe('all');
	});

	it('the pool is who arrived once arrival opened, everyone before', () => {
		expect(seatingPoolOf({ ...open, arrivalOpenedAt: 5 }, roster)).toHaveLength(2);
		expect(seatingPoolOf(open, roster)).toHaveLength(3);
	});
});

describe('participantStage with arrival', () => {
	const base = {
		mode: 'ranked',
		registered: true,
		hasChosenTable: false,
		lost: null,
		seated: null,
		arrivalStarted: true,
	} as const;

	it('asks a registered person to say they are here, then waits with them', () => {
		expect(participantStage({ ...base, status: 'registrationOpen', arrived: false })).toBe(
			'arrive',
		);
		expect(participantStage({ ...base, status: 'registrationOpen', arrived: true })).toBe(
			'waitingHere',
		);
	});

	it('does not ask before the host started arrival', () => {
		expect(
			participantStage({
				...base,
				arrivalStarted: false,
				status: 'registrationOpen',
				arrived: false,
			}),
		).toBe('waiting');
	});

	it('lets a registered person arrive in the ranked preview window, and makes a walk-in wait', () => {
		expect(participantStage({ ...base, status: 'registrationClosed', arrived: false })).toBe(
			'arrive',
		);
		expect(participantStage({ ...base, status: 'registrationClosed', arrived: true })).toBe(
			'waitingClosed',
		);
		expect(participantStage({ ...base, status: 'registrationClosed', registered: false })).toBe(
			'arranging',
		);
	});

	it('after publishing, a no-show who is unseated can still arrive; an arrived one waits for a seat', () => {
		expect(participantStage({ ...base, status: 'published', seated: false, arrived: false })).toBe(
			'arrive',
		);
		expect(participantStage({ ...base, status: 'published', seated: false, arrived: true })).toBe(
			'waitingForSeat',
		);
		expect(participantStage({ ...base, status: 'published', seated: true, arrived: false })).toBe(
			'myTable',
		);
	});

	it('keeps older sessions as they were', () => {
		expect(
			participantStage({
				...base,
				arrivalStarted: false,
				status: 'registrationClosed',
				registered: false,
			}),
		).toBe('closedNotRegistered');
		expect(
			participantStage({ ...base, arrivalStarted: false, status: 'published', seated: false }),
		).toBe('waitingForSeat');
	});
});
