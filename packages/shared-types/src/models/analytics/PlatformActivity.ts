/**
 * Which apps and which groups were active lately: the contract between the
 * `getPlatformActivity` callable and the admin console.
 *
 * Counts only. No participant is ever named here.
 */

/** Every app the admin console reports on, measured or not. */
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

/** Apps that write nothing to the database, so nobody can tell if they were used. */
export const UNMEASURED_APPS: readonly PlatformApp[] = [
	PlatformApp.flow,
	PlatformApp.timer,
	PlatformApp.qr,
];

export const MEASURED_APPS: readonly PlatformApp[] = Object.values(PlatformApp).filter(
	(app) => !UNMEASURED_APPS.includes(app),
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
	/** The apps used in it, busiest first. */
	apps: PlatformApp[];
}

export interface PlatformActivity {
	days: PlatformActivityDays;
	/** Millis when the numbers were read; they may be served from memory for a few minutes. */
	generatedAt: number;
	/** Every measured app that had activity. An app missing here was quiet. */
	apps: AppActivity[];
	/** Most recently active first. */
	groups: GroupActivity[];
	/** All active groups, also those past the end of `groups`. */
	totalGroups: number;
	/** A read stopped at its limit, so the numbers are a minimum. */
	isPartial: boolean;
}
