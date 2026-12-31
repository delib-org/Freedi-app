import { MEASURED_APPS, PlatformApp, OPENS_ONLY_APPS, StatementType } from '@freedi/shared-types';
import type {
	AppActivity,
	AppOpens,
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
	/** Only for apps counted by how often they were opened. */
	opens?: AppOpens;
}

const byLabel = (a: PlatformApp, b: PlatformApp): number =>
	APP_LABELS[a].localeCompare(APP_LABELS[b]);

/** Before the first opening was ever counted, silence is not "quiet". */
function openingsRow(app: PlatformApp, counted: readonly AppOpens[]): AppRow {
	const opens = counted.find((entry) => entry.app === app);
	if (!opens) return { app, status: 'unmeasured' };

	return { app, status: opens.opens > 0 ? 'active' : 'quiet', opens };
}

/** Every app, always: active ones newest first, then quiet, then those counted by openings only. */
export function appRows(activity: PlatformActivity): AppRow[] {
	const active = [...activity.apps].sort((a, b) => b.lastActive - a.lastActive);
	const activeApps = new Set(active.map((entry) => entry.app));

	return [
		...active.map((entry): AppRow => ({ app: entry.app, status: 'active', activity: entry })),
		...MEASURED_APPS.filter((app) => !activeApps.has(app))
			.sort(byLabel)
			.map((app): AppRow => ({ app, status: 'quiet' })),
		...[...OPENS_ONLY_APPS].sort(byLabel).map((app) => openingsRow(app, activity.opens)),
	];
}

export type SpaceSort = 'lastActive' | 'contributions';

export interface SpaceFilter {
	app: PlatformApp | null;
	search: string;
	sort: SpaceSort;
}

/** With an app chosen, a space shows only what came from that app. */
function asSeenIn(space: GroupActivity, app: PlatformApp | null): GroupActivity[] {
	if (!app) return [space];
	const share = space.byApp.find((entry) => entry.app === app);
	if (!share) return [];
	const { contributions, written, people, lastActive } = share;

	return [{ ...space, contributions, written, people, lastActive }];
}

export function filterSpaces(
	spaces: readonly GroupActivity[],
	{ app, search, sort }: SpaceFilter,
): GroupActivity[] {
	const wanted = search.trim().toLocaleLowerCase();

	return spaces
		.flatMap((space) => asSeenIn(space, app))
		.filter((space) => space.title.toLocaleLowerCase().includes(wanted))
		.sort((a, b) => b[sort] - a[sort]);
}

const KIND_OF_APP: Partial<Record<PlatformApp, string>> = {
	[PlatformApp.class]: 'Class',
	[PlatformApp.agora]: 'Game',
	[PlatformApp.odyssey]: 'Voyage',
	[PlatformApp.flow]: 'Deliberation',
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
			return `https://join.wizcol.com/m/${id}`;
		case PlatformApp.massConsensus:
			return `https://mc.wizcol.com/q/${id}`;
		case PlatformApp.flow:
			return `https://wizcol-flow.web.app/#!/d/${id}`;
		default:
			return `https://app.wizcol.com/statement/${id}`;
	}
}

/** Everything that was contributed, everywhere or in one app: what a share is a share of. */
export function totalContributions(
	{ apps }: PlatformActivity,
	only: PlatformApp | null = null,
): number {
	return apps
		.filter(({ app }) => !only || app === only)
		.reduce((sum, { contributions }) => sum + contributions, 0);
}

export function percentOf(part: number, total: number): string {
	if (part === 0 || total === 0) return '0%';
	const percent = (part / total) * 100;

	return percent < 1 ? '<1%' : `${Math.round(percent)}%`;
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
