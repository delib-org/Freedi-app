import { describe, expect, it } from 'vitest';
import { PlatformApp, StatementType } from '@freedi/shared-types';
import type { GroupActivity, PlatformActivity } from '@freedi/shared-types';
import {
	appRows,
	filterSpaces,
	percentOf,
	periodOf,
	spaceKind,
	spaceUrl,
	timeAgo,
	totalContributions,
} from '../activity';

const space = (fields: Partial<GroupActivity>): GroupActivity => ({
	groupId: 'g',
	title: 'Pool rules',
	kind: 'statement',
	homeApp: PlatformApp.main,
	statementType: StatementType.group,
	byApp: [],
	contributions: 1,
	written: 0,
	people: 1,
	lastActive: 1,
	...fields,
});

const report = (apps: PlatformActivity['apps']): PlatformActivity => ({
	days: 7,
	generatedAt: 0,
	apps,
	opens: [],
	groups: [],
	totalGroups: 0,
	isPartial: false,
});

describe('appRows', () => {
	it('always lists all twelve apps, active first and unmeasured last', () => {
		const totals = { contributions: 1, written: 1, people: 1, groups: 1 };
		const rows = appRows(
			report([
				{ app: PlatformApp.sign, lastActive: 1, ...totals },
				{ app: PlatformApp.class, lastActive: 2, ...totals },
			]),
		);

		expect(rows).toHaveLength(12);
		expect(rows.slice(0, 2).map((row) => row.app)).toEqual([PlatformApp.class, PlatformApp.sign]);
		expect(rows[2].status).toBe('quiet');
		expect(rows.slice(-2).map((row) => row.app)).toEqual([PlatformApp.qr, PlatformApp.timer]);
		expect(rows.slice(-2).every((row) => row.status === 'unmeasured')).toBe(true);
	});
});

describe('filterSpaces', () => {
	const spaces = [
		space({ groupId: 'a', lastActive: 9, contributions: 1 }),
		space({
			groupId: 'b',
			lastActive: 5,
			contributions: 7,
			byApp: [{ app: PlatformApp.sign, contributions: 2, written: 1, people: 1, lastActive: 4 }],
			title: 'Budget',
		}),
	];
	const ids = (list: GroupActivity[]): string[] => list.map((entry) => entry.groupId);

	it('filters by app and by title, whatever the case', () => {
		const all = { app: null, search: '', sort: 'lastActive' } as const;

		expect(ids(filterSpaces(spaces, { ...all, app: PlatformApp.sign }))).toEqual(['b']);
		expect(ids(filterSpaces(spaces, { ...all, search: ' POOL' }))).toEqual(['a']);
	});

	it('shows only what came from the chosen app', () => {
		const [seen] = filterSpaces(spaces, { app: PlatformApp.sign, search: '', sort: 'lastActive' });

		expect(seen).toMatchObject({ contributions: 2, written: 1, lastActive: 4 });
	});

	it('sorts by the latest or by the busiest', () => {
		expect(ids(filterSpaces(spaces, { app: null, search: '', sort: 'lastActive' }))).toEqual([
			'a',
			'b',
		]);
		expect(ids(filterSpaces(spaces, { app: null, search: '', sort: 'contributions' }))).toEqual([
			'b',
			'a',
		]);
	});
});

describe('a space', () => {
	it('is named by the app it was made for, else by its type', () => {
		expect(spaceKind(space({ homeApp: PlatformApp.class }))).toBe('Class');
		expect(spaceKind(space({}))).toBe('Group');
	});

	it('opens in its own app, and a table registration does not open', () => {
		expect(spaceUrl(space({ homeApp: PlatformApp.sign }))).toBe('https://sign.wizcol.com/doc/g');
		expect(spaceUrl(space({}))).toBe('https://app.wizcol.com/statement/g');
		expect(spaceUrl(space({ kind: 'tables' }))).toBeNull();
	});
});

describe('periodOf and timeAgo', () => {
	it('falls back to seven days', () => {
		expect(periodOf('nonsense').days).toBe(7);
		expect(periodOf('24h').days).toBe(1);
	});

	it('speaks in the largest whole unit', () => {
		const hour = 3_600_000;
		expect(timeAgo(0, 10_000)).toBe('Just now');
		expect(timeAgo(0, 3 * hour)).toBe('3 h ago');
		expect(timeAgo(0, 25 * hour)).toBe('1 day ago');
	});
});

describe('an app counted by openings', () => {
	const statusAfter = (opens: number): string | undefined =>
		appRows({
			...report([]),
			opens: [{ app: PlatformApp.timer, opens, lastOpened: opens, countedSince: 1 }],
		}).find((row) => row.app === PlatformApp.timer)?.status;

	it('is active or quiet once openings are counted', () => {
		expect(statusAfter(0)).toBe('quiet');
		expect(statusAfter(4)).toBe('active');
	});
});

describe('shares', () => {
	it('are of everything, or of one app', () => {
		const totals = { written: 0, people: 1, groups: 1, lastActive: 1 };
		const both = report([
			{ app: PlatformApp.sign, contributions: 30, ...totals },
			{ app: PlatformApp.class, contributions: 10, ...totals },
		]);

		expect(totalContributions(both)).toBe(40);
		expect(totalContributions(both, PlatformApp.class)).toBe(10);
	});

	it('never call something nothing', () => {
		expect(percentOf(1, 1000)).toBe('<1%');
		expect(percentOf(1, 4)).toBe('25%');
		expect(percentOf(0, 0)).toBe('0%');
	});
});
