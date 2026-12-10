import { tableAssignmentLeadOf } from '@freedi/shared-types';
import type { TableAssignmentRosterEntry } from '@freedi/shared-types';

/** How a person's table relates to what they asked for: the pill on My table. */
export type ChoiceOutcome =
	| { kind: 'choice'; rank: number }
	| { kind: 'outside' }
	| { kind: 'none' };

export function choiceOutcome(preferences: readonly string[], topicId: string): ChoiceOutcome {
	if (preferences.length === 0) return { kind: 'none' };

	const index = preferences.indexOf(topicId);

	return index >= 0 ? { kind: 'choice', rank: index + 1 } : { kind: 'outside' };
}

/** The names of the others at a published table; a name not yet readable is left out. */
export function matesOfRunTable(
	memberUids: readonly string[],
	myUid: string,
	roster: readonly TableAssignmentRosterEntry[],
): string[] {
	const names = new Map(roster.map((entry) => [entry.uid, entry.fullName]));

	return memberUids.flatMap((uid) => (uid === myUid ? [] : (names.get(uid) ?? [])));
}

/** The names of the others who chose the same table (free mode). */
export function matesAtChosenTable(
	tableIndex: number,
	myUid: string,
	roster: readonly TableAssignmentRosterEntry[],
): string[] {
	return roster
		.filter((entry) => entry.chosenTableIndex === tableIndex && entry.uid !== myUid)
		.map((entry) => entry.fullName);
}

/**
 * Who leads the table, for the person looking at it: `self` when it is them,
 * `other` with the lead's name when a tablemate's card is readable, else none.
 */
export type TableLeadView = { kind: 'self' } | { kind: 'other'; name: string } | { kind: 'none' };

export function tableLeadView(
	memberUids: readonly string[],
	myUid: string,
	roster: readonly TableAssignmentRosterEntry[],
	myCard?: Pick<TableAssignmentRosterEntry, 'uid' | 'registeredAt' | 'canLeadTable'>,
): TableLeadView {
	const cards = myCard && !roster.some((e) => e.uid === myUid) ? [...roster, myCard] : roster;
	const members = new Set(memberUids);
	const lead = tableAssignmentLeadOf(cards.filter((card) => members.has(card.uid)));

	if (!lead) return { kind: 'none' };
	if (lead.uid === myUid) return { kind: 'self' };
	const name = roster.find((entry) => entry.uid === lead.uid)?.fullName;

	return name === undefined ? { kind: 'none' } : { kind: 'other', name };
}

export interface SeatPoint {
	x: number;
	y: number;
}

/** Evenly spaced seats around the table, the first one (the person's own) on top. */
export function seatPoints(count: number, center: number, radius: number): SeatPoint[] {
	return Array.from({ length: count }, (_, seat) => {
		const angle = (2 * Math.PI * seat) / count;

		return {
			x: Math.round(center + radius * Math.sin(angle)),
			y: Math.round(center - radius * Math.cos(angle)),
		};
	});
}
