import { describe, expect, it, vi } from 'vitest';
import { GROUP_NAME_COUNT } from '@freedi/shared-types';
import type { ClassTable } from '@freedi/shared-types';
import type { RosterSubscription } from '@/lib/classroom/rosterPrivacy';

const words = import.meta.glob<{ default: Record<string, string> }>('../../locales/needs/*.ts', {
	eager: true,
});
vi.mock('@/lib/i18n', () => ({
	t: (key: string) => (key === 'needs.group.names' ? 'Dragons|Wolves' : key),
}));

import { groupName, membersOf } from '../groups';

describe('the names of the groups', () => {
	it.each(Object.entries(words))('%s has a name of its own for each number', (_, file) => {
		const names = file.default['needs.group.names'].split('|').map((name) => name.trim());
		expect(names).toHaveLength(GROUP_NAME_COUNT);
		expect(new Set(names).size).toBe(GROUP_NAME_COUNT);
		expect(names.every(Boolean)).toBe(true);
	});

	it('begins again after the last name', () => {
		expect([0, 1, 2].map(groupName)).toEqual(['Dragons', 'Wolves', 'Dragons']);
	});
});

describe('membersOf', () => {
	it('keeps the order they speak in, and names whoever has no name yet', () => {
		const table = { memberUids: ['b', 'a', 'x'] } as ClassTable;
		const subs = [
			{ userId: 'a', user: { displayName: 'Dana' } },
			{ userId: 'b', user: { displayName: 'Omer' } },
		] as RosterSubscription[];
		expect(membersOf(table, subs, 'a')).toEqual([
			{ uid: 'b', name: 'Omer', isMe: false },
			{ uid: 'a', name: 'Dana', isMe: true },
			{ uid: 'x', name: 'table.unnamed', isMe: false },
		]);
		expect(membersOf(null, subs)).toEqual([]);
	});
});
