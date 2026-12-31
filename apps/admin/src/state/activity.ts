import m from 'mithril';
import type {
	GetPlatformActivityRequest,
	PlatformActivity,
	PlatformActivityDays,
} from '@freedi/shared-types';
import { logError } from '@freedi/shared-utils';
import { functions, httpsCallable } from '../lib/firebase';

interface ActivityState {
	/** The last report that arrived; it stays on screen while the next one loads. */
	report: PlatformActivity | null;
	loading: boolean;
	failed: boolean;
}

const state: ActivityState = { report: null, loading: false, failed: false };

let latestRequest = 0;

export async function loadActivity(days: PlatformActivityDays): Promise<void> {
	const request = ++latestRequest;
	state.loading = true;
	state.failed = false;
	m.redraw();

	try {
		const read = httpsCallable<GetPlatformActivityRequest, PlatformActivity>(
			functions,
			'getPlatformActivity',
		);
		const { data } = await read({ days });
		// The admin may have moved to another period while this was on its way.
		if (request !== latestRequest) return;
		state.report = data;
	} catch (error) {
		if (request !== latestRequest) return;
		state.failed = true;
		logError(error, { operation: 'admin.activity.loadActivity', metadata: { days } });
	}

	state.loading = false;
	m.redraw();
}

/** Signed out, or no longer an admin: nothing of the report may stay. */
export function clearActivity(): void {
	latestRequest += 1;
	state.report = null;
	state.loading = false;
	state.failed = false;
}

export function getActivityState(): Readonly<ActivityState> {
	return state;
}
