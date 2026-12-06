import { useCallback, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { StageState, StudioProcess, StudioProcessStage } from '@freedi/shared-types';
import { useTranslation } from '@freedi/shared-i18n/react';
import { useToastUndo } from '@/components/atomic/molecules/ToastUndo';
import {
	studioProcessStageRemove,
	studioProcessStageSave,
	studioProcessUpdate,
} from '@/db/processFunctions';
import { dependantsOf, movedOrder, patchOfStage, stageHoldsSomething } from '@/process/stageModel';
import { logError } from '@/utils/logError';

/**
 * What a manager does to the stage as a whole: change its state (skipping is
 * immediate, with Undo), move it, remove it. Removing an empty stage goes at
 * once with Undo; one that holds something asks first, in one sentence.
 */

export interface UseStageOps {
	changeState: (next: StageState) => void;
	move: (step: -1 | 1) => void;
	/** Removes at once (empty stage) or asks first (`confirmingRemove`). */
	requestRemove: () => void;
	confirmingRemove: boolean;
	cancelRemove: () => void;
	confirmRemove: () => Promise<void>;
	/** Later stages that would lose this stage as a source. */
	dependants: number;
}

export function useStageOps(
	organizationId: string,
	process: StudioProcess,
	stage: StudioProcessStage,
	save: (patch: { state: StageState }) => Promise<boolean>,
): UseStageOps {
	const { t } = useTranslation();
	const navigate = useNavigate();
	const { showUndo } = useToastUndo();
	const [confirmingRemove, setConfirmingRemove] = useState(false);
	const { processId } = process;
	const { stageId } = stage;
	const processHref = `/orgs/${organizationId}/processes/${processId}`;
	const dependants = dependantsOf(process.stages, stageId).length;

	const changeState = useCallback(
		(next: StageState) => {
			const previous = stage.state;
			void save({ state: next }).then((saved) => {
				if (!saved || next !== 'skipped') return;
				showUndo({
					message: t('The stage was skipped'),
					onUndo: () => void save({ state: previous }),
				});
			});
		},
		[stage.state, save, showUndo, t],
	);

	const move = useCallback(
		(step: -1 | 1) => {
			const stageOrder = movedOrder(process.stages, stageId, step);
			studioProcessUpdate({ organizationId, processId, patch: { stageOrder } }).catch(
				(error: unknown) =>
					logError(error, {
						operation: 'Stage.move',
						organizationId,
						metadata: { processId, stageId, step },
					}),
			);
		},
		[organizationId, process.stages, processId, stageId],
	);

	const removeNow = useCallback(
		async (withUndo: boolean) => {
			const position = process.stages.findIndex((candidate) => candidate.stageId === stageId);
			const snapshot = stage;
			try {
				await studioProcessStageRemove({
					organizationId,
					processId,
					stageId,
					unlinkActivities: true,
				});
				navigate(processHref);
				if (!withUndo) return;
				showUndo({
					message: t('The stage was removed'),
					onUndo: () => {
						studioProcessStageSave({
							organizationId,
							processId,
							stageId,
							stage: patchOfStage(snapshot),
							position: position < 0 ? null : position,
						}).catch((error: unknown) =>
							logError(error, { operation: 'Stage.restore', organizationId }),
						);
					},
				});
			} catch (error) {
				logError(error, {
					operation: 'Stage.remove',
					organizationId,
					metadata: { processId, stageId },
				});
				throw error;
			}
		},
		[navigate, organizationId, process.stages, processHref, processId, showUndo, stage, stageId, t],
	);

	const requestRemove = useCallback(() => {
		if (stageHoldsSomething(stage, dependants)) {
			setConfirmingRemove(true);

			return;
		}
		void removeNow(true).catch(() => undefined);
	}, [dependants, removeNow, stage]);

	const confirmRemove = useCallback(async () => {
		// A stage that held something was confirmed first and has no Undo: its
		// activities and sources are not put back by re-saving the stage.
		await removeNow(false);
		setConfirmingRemove(false);
	}, [removeNow]);

	return {
		changeState,
		move,
		requestRemove,
		confirmingRemove,
		cancelRemove: () => setConfirmingRemove(false),
		confirmRemove,
		dependants,
	};
}
