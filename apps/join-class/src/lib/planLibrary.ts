import m from 'mithril';
import type { ClassGame, ClassLibraryPlan, ClassPlan } from '@freedi/shared-types';
import { classPlanLibrary } from './classroom/api';
import { onBeforeSignOut } from './user';

/**
 * The games library (docs/ia/join-class-plan-library.md): the system admins' plans, which every
 * teacher may start from or copy. Read from the server when a teacher screen opens; what was read
 * stays on show while it is read again.
 */

/** A library plan in the shapes the teacher's own plans have, with no owner: nobody edits it here. */
export interface LibraryPlan {
	plan: ClassPlan;
	games: ClassGame[];
}

const NO_OWNER = '';

let plans: LibraryPlan[] | null = null;
let failed = false;
let reading: Promise<void> | null = null;

onBeforeSignOut(() => {
	plans = null;
	failed = false;
	reading = null;
});

function libraryPlanOf(raw: ClassLibraryPlan): LibraryPlan {
	const { games, ...plan } = raw;
	const times = { createdAt: raw.lastUpdate, lastUpdate: raw.lastUpdate };

	return {
		plan: { ...plan, ownerUid: NO_OWNER, ...times },
		games: games.map((game) => ({ ...game, planId: raw.planId, ownerUid: NO_OWNER, ...times })),
	};
}

/** Never rejects: `libraryFailed` says it could not be read (the call reports the error). */
export function readLibrary(): Promise<void> {
	if (reading) return reading;
	failed = false;
	const mine = classPlanLibrary()
		.then((answer) => {
			if (reading === mine) plans = answer.plans.map(libraryPlanOf);
		})
		.catch(() => {
			if (reading === mine) failed = true;
		})
		.finally(() => {
			if (reading === mine) reading = null;
			m.redraw();
		});
	reading = mine;

	return mine;
}

export const libraryPlans = (): readonly LibraryPlan[] => plans ?? [];

export const libraryFailed = (): boolean => failed && plans === null;

export function libraryPlan(planId: string): LibraryPlan | undefined {
	return plans?.find((entry) => entry.plan.planId === planId);
}
