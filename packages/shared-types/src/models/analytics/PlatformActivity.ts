/**
 * Which apps and which groups were active lately: the contract between the
 * `getPlatformActivity` callable and the admin console.
 *
 * Counts only. No participant is ever named here.
 */

/** Every app the admin console reports on. */
export enum PlatformApp {
	main = 'main',
	massConsensus = 'mass-consensus',
	sign = 'sign',
	join = 'join',
	class = 'class',
	agora = 'agora',
	odyssey = 'odyssey',
	tables = 'tables',
	studio = 'studio',
	flow = 'flow',
	timer = 'timer',
	qr = 'qr',
}

/** Apps that save nothing people do: only how often they were opened is counted. */
export const OPENS_ONLY_APPS: readonly PlatformApp[] = [PlatformApp.timer, PlatformApp.qr];

export const MEASURED_APPS: readonly PlatformApp[] = Object.values(PlatformApp).filter(
	(app) => !OPENS_ONLY_APPS.includes(app),
);

/** How many days back the console may look. */
export const PLATFORM_ACTIVITY_DAYS = [1, 7, 30] as const;

export type PlatformActivityDays = (typeof PLATFORM_ACTIVITY_DAYS)[number];

export interface GetPlatformActivityRequest {
	days: PlatformActivityDays;
}

/** What one app or one group did inside the window. */
export interface ActivityTotals {
	/** Things people wrote, rated, voted on, signed or registered for. */
	contributions: number;
	/** Those of them that are text: statements, answers, needs, proposals. The rest rated or chose. */
	written: number;
	/** Different accounts behind those contributions. */
	people: number;
	/** Millis of the latest contribution. */
	lastActive: number;
}

export interface AppActivity extends ActivityTotals {
	app: PlatformApp;
	/** Different groups the app was used in. */
	groups: number;
}

export interface AppOpens {
	app: PlatformApp;
	opens: number;
	/** Millis of the latest opening in the window, 0 when there was none. */
	lastOpened: number;
	/** Millis of the first opening ever counted: before it, silence means nothing. */
	countedSince: number;
}

/** What one app brought to one group. */
export interface AppShare extends ActivityTotals {
	app: PlatformApp;
}

/** What a group is: the top of a discussion, or a table registration. */
export type ActivityGroupKind = 'statement' | 'tables';

export interface GroupActivity extends ActivityTotals {
	groupId: string;
	title: string;
	kind: ActivityGroupKind;
	/** The app the group itself was made for; others may be used inside it. */
	homeApp: PlatformApp;
	/** The statement type of the top statement (group, question, document…). Absent for tables. */
	statementType?: string;
	/** What came from each app, busiest first. */
	byApp: AppShare[];
}

export interface PlatformActivity {
	days: PlatformActivityDays;
	/** Millis when the numbers were read; they may be served from memory for a few minutes. */
	generatedAt: number;
	/** Every measured app that had activity. An app missing here was quiet. */
	apps: AppActivity[];
	/** Timer and QR. Empty until the first opening was ever counted. */
	opens: AppOpens[];
	/** Most recently active first. */
	groups: GroupActivity[];
	/** All active groups, also those past the end of `groups`. */
	totalGroups: number;
	/** A read stopped at its limit, so the numbers are a minimum. */
	isPartial: boolean;
}
