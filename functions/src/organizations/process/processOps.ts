import { HttpsError } from 'firebase-functions/v2/https';
import type { StudioProcess, StudioProcessPatch } from '@freedi/shared-types';
import { cleanText, nullToUndefined } from './requestHelpers';

/**
 * Head edits of a process: name, goal, status, closing note, order, archive.
 * Pure changes to a reconciled draft; a throw is a refusal.
 */

function applyOptionalText(
	draft: StudioProcess,
	key: 'closingNote',
	value: string | undefined,
): void {
	if (value === undefined) return;
	const text = cleanText(value);
	if (text) draft[key] = text;
	else delete draft[key];
}

function applyStatus(draft: StudioProcess, status: StudioProcess['status'], now: number): void {
	switch (status) {
		case 'goalReached':
		case 'goalNotReached':
			// The manager ends a process; nothing else ever does.
			draft.status = status;
			draft.endedAt = now;

			return;
		case 'running':
			// Reopen (or start): the old outcome and its note no longer apply.
			draft.status = 'running';
			delete draft.endedAt;
			delete draft.closingNote;

			return;
		case 'planning':
			if (draft.status !== 'planning') {
				throw new HttpsError(
					'failed-precondition',
					'A process that has started cannot go back to planning',
				);
			}

			return;
	}
}

function applyStageOrder(draft: StudioProcess, stageOrder: string[]): void {
	const byId = new Map(draft.stages.map((stage) => [stage.stageId, stage]));
	const isPermutation =
		stageOrder.length === draft.stages.length &&
		new Set(stageOrder).size === stageOrder.length &&
		stageOrder.every((id) => byId.has(id));
	if (!isPermutation) {
		throw new HttpsError('invalid-argument', 'stageOrder must list every stage exactly once');
	}
	draft.stages = stageOrder.map((id) => byId.get(id) as StudioProcess['stages'][number]);
}

/** Applies a head patch. An absent (or null) field is unchanged. */
export function applyProcessPatch(
	draft: StudioProcess,
	patch: StudioProcessPatch,
	now: number,
): void {
	const name = nullToUndefined(patch.name);
	if (name !== undefined) {
		const text = cleanText(name);
		if (!text) throw new HttpsError('invalid-argument', 'A process needs a name');
		draft.name = text;
	}

	const goal = nullToUndefined(patch.goal);
	if (goal !== undefined) {
		const text = cleanText(goal);
		if (!text) throw new HttpsError('invalid-argument', 'A process needs a goal');
		draft.goal = text;
	}

	const status = nullToUndefined(patch.status);
	if (status !== undefined) applyStatus(draft, status, now);
	applyOptionalText(draft, 'closingNote', nullToUndefined(patch.closingNote));

	const alreadyHappened = nullToUndefined(patch.alreadyHappened);
	if (alreadyHappened !== undefined) draft.alreadyHappened = alreadyHappened;

	const stageOrder = nullToUndefined(patch.stageOrder);
	if (stageOrder !== undefined) applyStageOrder(draft, stageOrder);

	const archived = nullToUndefined(patch.archived);
	if (archived !== undefined) draft.archived = archived;
}
