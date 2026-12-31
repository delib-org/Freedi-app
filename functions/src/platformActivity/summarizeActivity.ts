import type {
	ActivityGroupKind,
	AppActivity,
	GroupActivity,
	PlatformApp,
} from '@freedi/shared-types';

/** One thing one person did, in one app, in one group. */
export interface ActivityEvent {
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
	people: Set<string>;
	lastActive: number;
}

function add(tally: Tally, event: ActivityEvent): void {
	tally.contributions += 1;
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

const emptyTally = (): Tally => ({ contributions: 0, people: new Set(), lastActive: 0 });

const totalsOf = (tally: Tally) => ({
	contributions: tally.contributions,
	people: tally.people.size,
	lastActive: tally.lastActive,
});

/** Turns single events into one row per app and one row per group. */
export function summarizeActivity(
	events: readonly ActivityEvent[],
	groupDetails: ReadonlyMap<string, GroupDetails>,
): { apps: AppActivity[]; groups: GroupActivity[] } {
	const apps = new Map<PlatformApp, Tally & { groups: Set<string> }>();
	const groups = new Map<string, Tally & { apps: Map<PlatformApp, number> }>();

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
			apps: new Map<PlatformApp, number>(),
		}));
		add(groupTally, event);
		groupTally.apps.set(event.app, (groupTally.apps.get(event.app) ?? 0) + 1);
	}

	return {
		apps: [...apps.entries()]
			.map(([app, tally]) => ({ app, groups: tally.groups.size, ...totalsOf(tally) }))
			.sort((a, b) => b.lastActive - a.lastActive),
		groups: [...groups.entries()]
			.map(([groupId, tally]) => ({
				groupId,
				...(groupDetails.get(groupId) as GroupDetails),
				apps: [...tally.apps.entries()].sort((a, b) => b[1] - a[1]).map(([app]) => app),
				...totalsOf(tally),
			}))
			.sort((a, b) => b.lastActive - a.lastActive),
	};
}
