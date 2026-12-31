import { MEASURED_APPS, PlatformApp, StatementType, UNMEASURED_APPS } from '@freedi/shared-types';
import type {
	AppActivity,
	GroupActivity,
	PlatformActivity,
	PlatformActivityDays,
} from '@freedi/shared-types';
import { APP_LABELS } from './apps';

export type ActivityPeriod = '24h' | '7d' | '30d';

export const DEFAULT_PERIOD: ActivityPeriod = '7d';

export const PERIODS: ReadonlyArray<{
	id: ActivityPeriod;
	days: PlatformActivityDays;
	label: string;
}> = [
	{ id: '24h', days: 1, label: 'Last 24 hours' },
	{ id: '7d', days: 7, label: 'Last 7 days' },
	{ id: '30d', days: 30, label: 'Last 30 days' },
];

export function periodOf(value: unknown): (typeof PERIODS)[number] {
	return PERIODS.find((period) => period.id === value) ?? PERIODS[1];
}

export type AppStatus = 'active' | 'quiet' | 'unmeasured';

export interface AppRow {
	app: PlatformApp;
	status: AppStatus;
	/** Absent unless the app was active. */
	activity?: AppActivity;
}

const byLabel = (a: PlatformApp, b: PlatformApp): number =>
	APP_LABELS[a].localeCompare(APP_LABELS[b]);

/** Every app, always: active ones newest first, then quiet, then those nobody can measure. */
export function appRows(activity: PlatformActivity): AppRow[] {
	const active = [...activity.apps].sort((a, b) => b.lastActive - a.lastActive);
	const activeApps = new Set(active.map((entry) => entry.app));

	return [
		...active.map((entry): AppRow => ({ app: entry.app, status: 'active', activity: entry })),
		...MEASURED_APPS.filter((app) => !activeApps.has(app))
			.sort(byLabel)
			.map((app): AppRow => ({ app, status: 'quiet' })),
		...[...UNMEASURED_APPS].sort(byLabel).map((app): AppRow => ({ app, status: 'unmeasured' })),
	];
}

export type SpaceSort = 'lastActive' | 'contributions';

export interface SpaceFilter {
	app: PlatformApp | null;
	search: string;
	sort: SpaceSort;
}

export function filterSpaces(
	spaces: readonly GroupActivity[],
	{ app, search, sort }: SpaceFilter,
): GroupActivity[] {
	const wanted = search.trim().toLocaleLowerCase();

	return spaces
		.filter((space) => !app || space.apps.includes(app))
		.filter((space) => space.title.toLocaleLowerCase().includes(wanted))
		.sort((a, b) => b[sort] - a[sort]);
}

const KIND_OF_APP: Partial<Record<PlatformApp, string>> = {
	[PlatformApp.class]: 'Class',
	[PlatformApp.agora]: 'Game',
	[PlatformApp.odyssey]: 'Voyage',
	[PlatformApp.sign]: 'Document',
	[PlatformApp.tables]: 'Table registration',
};

const KIND_OF_TYPE: Record<string, string> = {
	[StatementType.group]: 'Group',
	[StatementType.question]: 'Question',
	[StatementType.document]: 'Document',
};

export function spaceKind(space: GroupActivity): string {
	return KIND_OF_APP[space.homeApp] ?? KIND_OF_TYPE[space.statementType ?? ''] ?? 'Discussion';
}

/** Where a space opens. A table registration has no page an outsider can open. */
export function spaceUrl({ groupId, kind, homeApp }: GroupActivity): string | null {
	if (kind === 'tables') return null;
	const id = encodeURIComponent(groupId);

	switch (homeApp) {
		case PlatformApp.sign:
			return `https://sign.wizcol.com/doc/${id}`;
		case PlatformApp.join:
			return `https://join.wizcol.com/q/${id}`;
		case PlatformApp.massConsensus:
			return `https://mc.wizcol.com/q/${id}`;
		default:
			return `https://app.wizcol.com/statement/${id}`;
	}
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** "5 min ago", for a console whose question is how long ago something happened. */
export function timeAgo(at: number, now: number): string {
	const passed = Math.max(0, now - at);
	if (passed < MINUTE) return 'Just now';
	if (passed < HOUR) return `${Math.floor(passed / MINUTE)} min ago`;
	if (passed < DAY) return `${Math.floor(passed / HOUR)} h ago`;
	const days = Math.floor(passed / DAY);

	return days === 1 ? '1 day ago' : `${days} days ago`;
}
