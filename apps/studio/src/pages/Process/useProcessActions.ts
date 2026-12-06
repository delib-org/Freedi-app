import { useCallback, useEffect, useMemo, useRef } from 'react';
import { stageTools, type StudioProcess, type StudioProcessStage } from '@freedi/shared-types';
import { useTranslation } from '@freedi/shared-i18n/react';
import { useToastUndo } from '@/components/atomic/molecules/ToastUndo';
import {
	studioProcessStageRemove,
	studioProcessStageSave,
	studioProcessUpdate,
} from '@/db/processFunctions';
import { logError } from '@/utils/logError';

/**
 * The quick actions of the process screen: add a goal, reopen, archive, move a
 * stage up or down, skip it (with Undo) and remove it (with Undo when it is
 * empty, after a question when it holds something). Each one is a callable; a
 * failure is logged with its context and said in one short toast.
 */

export interface UseProcessActionsOptions {
	process: StudioProcess;
	/** A plain one-way confirmation or error line. */
	onToast: (message: string) => void;
}

export interface ProcessActions {
	addGoal: (goal: string) => Promise<void>;
	reopen: () => Promise<void>;
	/** Throws, so a confirm dialog can show its own error. */
	archive: () => Promise<void>;
	moveStage: (stageId: string, delta: -1 | 1) => Promise<void>;
	skipStage: (stage: StudioProcessStage) => Promise<void>;
	/** Removes at once and offers Undo. For a stage that holds nothing. */
	removeEmptyStage: (stage: StudioProcessStage) => Promise<void>;
	/** Removes for good, unlinking its activities (they stay in their apps). */
	removeStage: (stage: StudioProcessStage) => Promise<void>;
}

/** A stage is empty when removing it loses nothing and no later stage is based on it. */
export function isStageEmpty(process: StudioProcess, stage: StudioProcessStage): boolean {
	const usedLater = process.stages.some((other) => other.sourceStageIds.includes(stage.stageId));

	return (
		stage.activities.length === 0 &&
		stage.outsideLinks.length === 0 &&
		stage.keyNumbers.length === 0 &&
		!stage.learned?.trim() &&
		!stage.processingNote?.trim() &&
		!usedLater
	);
}

export function useProcessActions({ process, onToast }: UseProcessActionsOptions): ProcessActions {
	const { t } = useTranslation();
	const { showUndo } = useToastUndo();
	const { organizationId, processId } = process;

	// The order as the next click should see it: it moves on at once, so two quick
	// clicks do not both start from the order the server last showed.
	const orderRef = useRef<string[]>([]);
	useEffect(() => {
		orderRef.current = process.stages.map((stage) => stage.stageId);
	}, [process.stages]);

	const attempt = useCallback(
		async (operation: string, work: () => Promise<void>): Promise<void> => {
			try {
				await work();
			} catch (error) {
				logError(error, {
					operation: `Process.${operation}`,
					organizationId,
					statementId: processId,
				});
				onToast(t('Could not save. Please try again.'));
			}
		},
		[organizationId, processId, onToast, t],
	);

	return useMemo<ProcessActions>(() => {
		const update = (patch: Parameters<typeof studioProcessUpdate>[0]['patch']) =>
			studioProcessUpdate({ organizationId, processId, patch });

		const saveState = (stageId: string, state: StudioProcessStage['state']) =>
			studioProcessStageSave({ organizationId, processId, stageId, stage: { state } });

		const restore = (stage: StudioProcessStage, position: number) =>
			studioProcessStageSave({
				organizationId,
				processId,
				stageId: stage.stageId,
				position,
				stage: {
					name: stage.name,
					tools: stageTools(stage),
					purpose: stage.purpose,
					audience: stage.audience,
					startsAt: stage.startsAt,
					endsAt: stage.endsAt,
					state: stage.state,
					sourceStageIds: stage.sourceStageIds,
				},
			});

		return {
			addGoal: (goal) =>
				attempt('addGoal', async () => {
					await update({ goal });
					onToast(t('Saved'));
				}),

			reopen: () =>
				attempt('reopen', async () => {
					await update({ status: 'running' });
					onToast(t('The process is running again.'));
				}),

			archive: async () => {
				await update({ archived: true });
			},

			moveStage: (stageId, delta) =>
				attempt('moveStage', async () => {
					const previous = orderRef.current;
					const order = [...previous];
					const from = order.indexOf(stageId);
					const to = from + delta;
					if (from < 0 || to < 0 || to >= order.length) return;
					[order[from], order[to]] = [order[to], order[from]];
					orderRef.current = order;
					try {
						await update({ stageOrder: order });
					} catch (error) {
						orderRef.current = previous;
						throw error;
					}
				}),

			skipStage: (stage) =>
				attempt('skipStage', async () => {
					const previous = stage.state;
					await saveState(stage.stageId, 'skipped');
					showUndo({
						message: t('Stage skipped'),
						onUndo: () =>
							void attempt('undoSkip', () =>
								saveState(stage.stageId, previous).then(() => undefined),
							),
					});
				}),

			removeEmptyStage: (stage) =>
				attempt('removeEmptyStage', async () => {
					const position = process.stages.findIndex((s) => s.stageId === stage.stageId);
					await studioProcessStageRemove({ organizationId, processId, stageId: stage.stageId });
					showUndo({
						message: t('Stage removed'),
						onUndo: () =>
							void attempt('undoRemove', () => restore(stage, position).then(() => undefined)),
					});
				}),

			removeStage: (stage) =>
				attempt('removeStage', async () => {
					await studioProcessStageRemove({
						organizationId,
						processId,
						stageId: stage.stageId,
						unlinkActivities: true,
					});
					onToast(t('Stage removed'));
				}),
		};
	}, [attempt, organizationId, processId, process.stages, onToast, showUndo, t]);
}
