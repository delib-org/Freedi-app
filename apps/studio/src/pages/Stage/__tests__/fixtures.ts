import type {
	StudioProcess,
	StudioProcessActivityRef,
	StudioProcessStage,
} from '@freedi/shared-types';
import type { StageActivityView } from '@/db/processActivities';

/** Builders shared by the Stage tests: a process of three stages and its activities. */

export function statementRef(id: string, label?: string): StudioProcessActivityRef {
	return {
		kind: 'statement',
		activityId: id,
		statementId: id,
		label,
		title: `Title ${id}`,
		addedBy: 'u',
		addedAt: 1,
	};
}

export function activityView(
	id: string,
	overrides: Partial<StageActivityView> = {},
): StageActivityView {
	return {
		ref: statementRef(id, overrides.label),
		activityId: id,
		title: `Title ${id}`,
		tool: 'join',
		lookup: 'found',
		runState: 'queued',
		numbers: [],
		...overrides,
	};
}

export function makeStage(
	stageId: string,
	overrides: Partial<StudioProcessStage> = {},
): StudioProcessStage {
	return {
		stageId,
		name: `Name of ${stageId}`,
		tool: 'join',
		state: 'planned',
		sourceStageIds: [],
		keyNumbers: [],
		activities: [],
		outsideLinks: [],
		...overrides,
	};
}

export function makeProcess(
	stages: StudioProcessStage[],
	overrides: Partial<StudioProcess> = {},
): StudioProcess {
	return {
		processDocId: 'org-1--proc-1',
		organizationId: 'org-1',
		processId: 'proc-1',
		name: 'Process',
		goal: 'The goal',
		status: 'running',
		stages,
		activityIds: [],
		createdBy: 'u',
		createdAt: 1,
		lastUpdate: 1,
		version: 1,
		...overrides,
	};
}
