import { useMemo } from 'react';
import { collection, query, where } from 'firebase/firestore';
import {
	Collections,
	legacyStageId,
	reconcileProcess,
	type StudioProcess,
} from '@freedi/shared-types';
import { db } from '@/firebase';
import {
	buildProcessView,
	byRecentActivity,
	selectProcessEntries,
} from '@/process/processSelectors';
import { stageOfActivity } from '@/process/processView';
import { useCollection, type SnapshotState } from './hooks';
import { useOrgActivities, useOrgActivity, useStatementsByIds } from './orgActivities';
import { useChildren, useOrgTopQuestions, useStatement } from './orgStatements';
import { useChildrenOfParents } from './surveyResults';

export { useStageActivities } from './processActivities';
export type { StageActivitiesState, StageActivityView, ActivityLookup } from './processActivities';

/**
 * Readers for Studio processes. One listener per organization on
 * `studioProcesses`, always with the `organizationId ==` filter: the rules
 * check it on a list and refuse the whole query without it, and there is no
 * `get` by id (a missing document is a failed read, not an empty one).
 *
 * "The process you see" is the stored document plus whatever the top question
 * still holds that no stage references (`reconcileProcess`), so a legacy top
 * question with no document reads as a process without any migration.
 */

/** Every stored process document of an organization. */
export function useOrgProcessDocs(
	organizationId: string | null | undefined,
): SnapshotState<StudioProcess[]> {
	const q = organizationId
		? query(
				collection(db, Collections.studioProcesses),
				where('organizationId', '==', organizationId),
			)
		: null;

	return useCollection<StudioProcess>(q, `studioProcesses:${organizationId ?? 'none'}`);
}

/**
 * One process as displayed: stored stages plus derived trailing ones. `data`
 * is null while loading, and when the id is not a process of this organization.
 */
export function useProcess(
	organizationId: string | null | undefined,
	processId: string | null | undefined,
	canReadChildren = true,
): SnapshotState<StudioProcess | null> {
	const docs = useOrgProcessDocs(organizationId);
	const top = useStatement(processId);
	// The activities under a top question are read by the people who administer it; for a
	// viewer the list is refused (a console error on every visit), and the stored stages
	// already carry what a viewer sees.
	const children = useChildren(canReadChildren ? processId : null);
	const link = useOrgActivity(organizationId, processId);
	const stored = useMemo(
		() => docs.data.find((process) => process.processId === processId) ?? null,
		[docs.data, processId],
	);

	const loading = docs.loading || top.loading || children.loading || link.loading;
	const error = docs.error ?? top.error ?? children.error ?? link.error;
	const data = useMemo(
		() =>
			loading || !organizationId
				? null
				: buildProcessView({
						organizationId,
						stored,
						top: top.data,
						children: children.data,
						link: link.data,
					}),
		[loading, organizationId, stored, top.data, children.data, link.data],
	);

	return { data, loading, error };
}

/** A process on the Processes list, reconciled into a full process. */
export interface ProcessListItem {
	process: StudioProcess;
	/** True while there is no stored document (a legacy top question). */
	derived: boolean;
}

/**
 * The Processes list of an organization: owned top questions plus link records
 * made as board items (not the ones a stage link made), minus anything now
 * inside a stage of another process, minus archived ones. Most recently
 * updated first; grouping by status is the screen's job.
 */
export function useProcessList(
	organizationId: string | null | undefined,
): SnapshotState<ProcessListItem[]> {
	const tops = useOrgTopQuestions(organizationId);
	const activities = useOrgActivities(organizationId);
	const docs = useOrgProcessDocs(organizationId);

	const ownedIds = useMemo(() => new Set(tops.data.map((top) => top.statementId)), [tops.data]);
	const linkedIds = useMemo(
		() =>
			activities.data
				.filter((record) => !record.viaProcess && !ownedIds.has(record.statementId))
				.map((record) => record.statementId),
		[activities.data, ownedIds],
	);
	const linkedTops = useStatementsByIds(linkedIds);

	const entries = useMemo(
		() =>
			selectProcessEntries({
				ownedTops: tops.data,
				links: activities.data,
				linkedTops: linkedTops.data,
				stored: docs.data,
			}),
		[tops.data, activities.data, linkedTops.data, docs.data],
	);

	// Owned tops carry their activities as children; a linked item is its own
	// activity and needs none. The children are what a legacy process derives
	// its stages from.
	const ownedEntryIds = useMemo(
		() => entries.filter((entry) => !entry.link).map((entry) => entry.processId),
		[entries],
	);
	const children = useChildrenOfParents(ownedEntryIds);

	const loading = tops.loading || activities.loading || docs.loading || linkedTops.loading;
	const childrenLoading = children.loading;
	const error = tops.error ?? activities.error ?? docs.error ?? linkedTops.error ?? children.error;

	const data = useMemo(() => {
		if (!organizationId || loading) return [];

		const byParent = new Map<string, typeof children.data>();
		for (const child of children.data) {
			if (child.hide) continue;
			const siblings = byParent.get(child.parentId) ?? [];
			siblings.push(child);
			byParent.set(child.parentId, siblings);
		}

		const items: ProcessListItem[] = [];
		for (const entry of entries) {
			// A linked item whose statement has not arrived (or is gone) cannot be shown.
			if (!entry.top) continue;
			const process = reconcileProcess(entry.stored, {
				top: entry.top,
				children: byParent.get(entry.processId) ?? [],
				link: entry.link,
			});
			items.push({ process, derived: entry.stored === null });
		}

		return items.sort((a, b) => byRecentActivity(a.process, b.process));
	}, [organizationId, loading, entries, children.data]);

	return { data, loading: loading || childrenLoading, error };
}

/**
 * The stage an activity belongs to, for the way back from the run view and the
 * results. The stored document answers when there is one; otherwise (and while
 * it loads) the derived id `legacyStageId(activityId)`, which is what a legacy
 * process gives that activity's stage.
 */
export function useStageIdOfActivity(
	organizationId: string | null | undefined,
	processId: string | null | undefined,
	activityId: string | null | undefined,
): string {
	const docs = useOrgProcessDocs(organizationId);
	const stored = docs.data.find((process) => process.processId === processId);
	const stage = stored && activityId ? stageOfActivity(stored.stages, activityId) : undefined;

	return stage?.stageId ?? legacyStageId(activityId ?? '');
}
