import { tableAssignmentLeadOf } from '@freedi/shared-types';
import type { TableAssignmentRosterEntry } from '@freedi/shared-types';

/**
 * Table leads (מנחה שולחן). A lead is never stored: it is the earliest-registered
 * member of a table who carries the volunteer mark (tableAssignmentLeadOf).
 */

/** The lead of a table among the cards of its members, or undefined when nobody volunteered. */
export function leadUidOf(
	memberUids: readonly string[],
	roster: readonly TableAssignmentRosterEntry[],
): string | undefined {
	const members = new Set(memberUids);

	return tableAssignmentLeadOf(roster.filter((entry) => members.has(entry.uid)))?.uid;
}

/** The lead's name; undefined when the table has none or the card is not readable yet. */
export function leadNameOf(
	memberUids: readonly string[],
	roster: readonly TableAssignmentRosterEntry[],
): string | undefined {
	const uid = leadUidOf(memberUids, roster);

	return roster.find((entry) => entry.uid === uid)?.fullName;
}

/** How many people volunteered to lead a table. */
export function volunteerCount(roster: readonly TableAssignmentRosterEntry[]): number {
	return roster.filter((entry) => entry.canLeadTable === true).length;
}

/** Only the volunteers when asked to, else everyone. */
export function onlyVolunteers(
	people: readonly TableAssignmentRosterEntry[],
	on: boolean,
): TableAssignmentRosterEntry[] {
	return on ? people.filter((person) => person.canLeadTable === true) : [...people];
}

/** Tables of a run that have a lead, out of all of them. */
export function leadCoverage(
	tables: ReadonlyArray<{ memberUids: readonly string[] }>,
	roster: readonly TableAssignmentRosterEntry[],
): { leads: number; tables: number } {
	return {
		leads: tables.filter((table) => leadUidOf(table.memberUids, roster) !== undefined).length,
		tables: tables.length,
	};
}
