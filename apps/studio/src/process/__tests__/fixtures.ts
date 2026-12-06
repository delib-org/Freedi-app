import type { StudioProcess, StudioProcessStage } from '@freedi/shared-types';

/** Builders for process screens' tests: a stage and a process with sensible defaults. */

export function makeStage(overrides: Partial<StudioProcessStage> = {}): StudioProcessStage {
	return {
		stageId: 'stage_1',
		name: 'Stage one',
		tool: 'sign',
		state: 'planned',
		sourceStageIds: [],
		keyNumbers: [],
		activities: [],
		outsideLinks: [],
		...overrides,
	};
}

export function makeProcess(overrides: Partial<StudioProcess> = {}): StudioProcess {
	return {
		processDocId: 'org-1--proc-1',
		organizationId: 'org-1',
		processId: 'proc-1',
		name: 'Pool rules',
		goal: 'Agree on the pool rules before summer',
		status: 'running',
		stages: [],
		activityIds: [],
		createdBy: 'user-1',
		createdAt: 1,
		lastUpdate: 1,
		version: 1,
		...overrides,
	};
}
