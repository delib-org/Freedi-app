import { useMemo } from 'react';
import { ActivityType } from '@freedi/shared-types';
import { deriveActivities, type ActivityRunState, type DerivedActivity } from '@freedi/event-core';
import { activityUrlResolver } from '@/config';
import { useChildren } from '@/db/orgStatements';
import {
	sumProgress,
	useQuestionProgressByTop,
	type ProgressCounts,
	type ProgressMap,
} from '@/db/progress';

/**
 * What the head menu's "Share" and "Send update" need: the activities that sit
 * directly under the process's top statement (the links participants use), the
 * roll-up state of those, and the participation counts of the whole subtree.
 * Read only while a manager has one of the two open, so a viewer pays nothing.
 */

export interface ProcessShareData {
	activities: DerivedActivity[];
	rollupState: ActivityRunState;
	hasJoin: boolean;
	totals: ProgressCounts;
	progressById: ProgressMap;
}

/** any open → open; else any frozen → frozen; else all closed → closed; else queued. */
export function computeRollupState(activities: DerivedActivity[]): ActivityRunState {
	if (activities.some((a) => a.runState === 'open')) return 'open';
	if (activities.some((a) => a.runState === 'frozen')) return 'frozen';
	if (activities.length > 0 && activities.every((a) => a.runState === 'closed')) return 'closed';

	return 'queued';
}

export function useProcessShareData(
	processId: string | null | undefined,
	enabled: boolean,
): ProcessShareData {
	const children = useChildren(enabled ? processId : null);
	const progress = useQuestionProgressByTop(enabled ? processId : null);

	const activities = useMemo(
		() =>
			deriveActivities(
				children.data.filter((child) => !child.hide),
				activityUrlResolver,
			),
		[children.data],
	);
	const totals = useMemo(() => sumProgress(progress.data), [progress.data]);

	return {
		activities,
		rollupState: computeRollupState(activities),
		hasJoin: activities.some((a) => a.type === ActivityType.join),
		totals,
		progressById: progress.data,
	};
}
