import {
	isTableAssignmentArrivalOpen,
	tableAssignmentHasArrival,
	tableAssignmentSeatingPool,
} from '@freedi/shared-types';
import type { TableAssignment, TableAssignmentRosterEntry } from '@freedi/shared-types';

/**
 * Arrival (הגעה) as the screens read it. A flag on the session
 * (`arrivalOpenedAt`) and a mark on each name card (`arrivedAt`), never a status.
 */

export type ArrivalSession = Pick<
	TableAssignment,
	'mode' | 'splitByTopic' | 'status' | 'arrivalOpenedAt' | 'arrangedAt'
>;

/** Where the session is in the arrival stage. `none`: older choose-a-table sessions. */
export type ArrivalStage = 'none' | 'notStarted' | 'open' | 'over';

export function arrivalStageOf(session: ArrivalSession): ArrivalStage {
	if (!tableAssignmentHasArrival(session)) return 'none';
	if (session.arrivalOpenedAt === undefined) return 'notStarted';

	return isTableAssignmentArrivalOpen(session) ? 'open' : 'over';
}

/** The session opened arrival at some point: only people who arrived are seated. */
export function usesArrival(session: ArrivalSession): boolean {
	return tableAssignmentHasArrival(session) && session.arrivalOpenedAt !== undefined;
}

export function hasArrived(person: Pick<TableAssignmentRosterEntry, 'arrivedAt'>): boolean {
	return person.arrivedAt !== undefined;
}

export function arrivedPeople(
	roster: readonly TableAssignmentRosterEntry[],
): TableAssignmentRosterEntry[] {
	return roster.filter(hasArrived);
}

export function notArrivedPeople(
	roster: readonly TableAssignmentRosterEntry[],
): TableAssignmentRosterEntry[] {
	return roster.filter((person) => !hasArrived(person));
}

/** The people the seating is (or will be) made of: the same rule the server uses. */
export function seatingPoolOf(
	session: ArrivalSession,
	roster: readonly TableAssignmentRosterEntry[],
): TableAssignmentRosterEntry[] {
	return tableAssignmentSeatingPool(session, roster);
}

/** The filters of Manage people. */
export const ROSTER_FILTERS = ['all', 'here', 'notYet', 'volunteered'] as const;
export type RosterFilter = (typeof ROSTER_FILTERS)[number];

export function parseRosterFilter(value: unknown): RosterFilter {
	return (ROSTER_FILTERS as readonly unknown[]).includes(value) ? (value as RosterFilter) : 'all';
}

export function applyRosterFilter(
	people: readonly TableAssignmentRosterEntry[],
	filter: RosterFilter,
): TableAssignmentRosterEntry[] {
	switch (filter) {
		case 'here':
			return arrivedPeople(people);
		case 'notYet':
			return notArrivedPeople(people);
		case 'volunteered':
			return people.filter((person) => person.canLeadTable === true);
		default:
			return [...people];
	}
}

/** The primary action of the host's stage screen, one per stage. */
export type HostPrimary = 'openArrival' | 'arrange' | 'close' | 'end';

export function hostPrimaryOf(session: ArrivalSession): HostPrimary {
	if (session.status !== 'registrationOpen') return 'end';
	const stage = arrivalStageOf(session);

	if (stage === 'notStarted') return 'openArrival';
	if (stage === 'open') return 'arrange';

	return 'close';
}
