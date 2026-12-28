import m from 'mithril';
import type { GameGroup } from '@freedi/shared-types';
import '@/styles/needs/class-results.scss';
import { classState } from '@/lib/classroom/classState';
import { membersOf } from '@/lib/needs/groups';

/** Who sits in a group, wherever its name stands on the teacher's screen. */

/** In the order they speak; empty while the class list or the group's table is not read. */
export function memberNames(tableId: string): string {
	if (!classState.rosterLoaded) return '';
	const table = classState.tables.find((other) => other.tableId === tableId) ?? null;

	return membersOf(table, classState.roster)
		.map(({ name }) => name)
		.join(', ');
}

export function membersLine({ tableId }: Pick<GameGroup, 'tableId'>): m.Children {
	const names = memberNames(tableId);

	return names ? m('span.needs-members', { dir: 'auto' }, names) : null;
}
