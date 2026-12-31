import type {
	ActivityGroupKind,
	AppActivity,
	AppShare,
	GroupActivity,
	PlatformApp,
} from '@freedi/shared-types';

/** How much one event stands for: one document can hold all the ratings of a student. */
export interface EventSize {
	count: number;
	/** Text, as against a rating, a vote or a signature. */
	isWritten: boolean;
}

/** What one person did at one time, in one app, in one group. */
export interface ActivityEvent extends EventSize {
	app: PlatformApp;
	/** Null when the group was deleted since: it still counts for the app. */
	groupId: string | null;
	personId: string;
	at: number;
}

export interface GroupDetails {
	title: string;
	kind: ActivityGroupKind;
	homeApp: PlatformApp;
	statementType?: string;
}

interface Tally {
	contributions: number;
	written: number;
	people: Set<string>;
	lastActive: number;
}

function add(tally: Tally, event: ActivityEvent): void {
	tally.contributions += event.count;
	if (event.isWritten) tally.written += event.count;
	tally.people.add(event.personId);
	tally.lastActive = Math.max(tally.lastActive, event.at);
}

function entryOf<K, V>(map: Map<K, V>, key: K, create: () => V): V {
	const existing = map.get(key);
	if (existing) return existing;
	const created = create();
	map.set(key, created);

	return created;
}

const emptyTally = (): Tally => ({
	contributions: 0,
	written: 0,
	people: new Set(),
	lastActive: 0,
});

const totalsOf = (tally: Tally) => ({
	contributions: tally.contributions,
	written: tally.written,
	people: tally.people.size,
	lastActive: tally.lastActive,
});

/** Turns single events into one row per app and one row per group. */
export function summarizeActivity(
	events: readonly ActivityEvent[],
	groupDetails: ReadonlyMap<string, GroupDetails>,
): { apps: AppActivity[]; groups: GroupActivity[] } {
	const apps = new Map<PlatformApp, Tally & { groups: Set<string> }>();
	const groups = new Map<string, Tally & { apps: Map<PlatformApp, Tally> }>();

	for (const event of events) {
		const appTally = entryOf(apps, event.app, () => ({
			...emptyTally(),
			groups: new Set<string>(),
		}));
		add(appTally, event);

		if (!event.groupId || !groupDetails.has(event.groupId)) continue;
		appTally.groups.add(event.groupId);

		const groupTally = entryOf(groups, event.groupId, () => ({
			...emptyTally(),
			apps: new Map<PlatformApp, Tally>(),
		}));
		add(groupTally, event);
		add(entryOf(groupTally.apps, event.app, emptyTally), event);
	}

	return {
		apps: [...apps.entries()]
			.map(([app, tally]) => ({ app, groups: tally.groups.size, ...totalsOf(tally) }))
			.sort((a, b) => b.lastActive - a.lastActive),
		groups: [...groups.entries()]
			.map(([groupId, tally]) => ({
				groupId,
				...(groupDetails.get(groupId) as GroupDetails),
				byApp: [...tally.apps.entries()]
					.map(([app, share]): AppShare => ({ app, ...totalsOf(share) }))
					.sort((a, b) => b.contributions - a.contributions),
				...totalsOf(tally),
			}))
			.sort((a, b) => b.lastActive - a.lastActive),
	};
}
