import { useMemo, useRef, useState } from 'react';
import type { StudioProcess, StudioProcessStage } from '@freedi/shared-types';
import { useTranslation } from '@freedi/shared-i18n/react';
import { StageForm, type StageFormSubmit } from '@/components/atomic/organisms/StageForm';
import { studioProcessLinkActivity, studioProcessStageSave } from '@/db/processFunctions';
import { classifyLinkFailure, mintStageId, refusalKey } from '@/process/stageDraft';
import { logError } from '@/utils/logError';
import SimpleModal from '../_shared/SimpleModal';
import { useFirstFieldFocus } from './useFirstFieldFocus';

/**
 * The Add / Edit stage step: the StageForm in a dialog, and what saving means.
 *
 * Saving = `fn_studioProcessStageSave` with a stage id minted here (so a retry
 * is the same stage, not a second one), then — for a new stage with pasted
 * links — `fn_studioProcessLinkActivity` with all of them (all or nothing).
 * When the link call says an activity sits in another stage, the form offers
 * "Move to this stage" and the call is repeated with `move: true`.
 */

export interface StageStepProps {
	mode: 'create' | 'edit';
	organizationId: string;
	process: StudioProcess;
	/** The stage being edited. */
	stage?: StudioProcessStage;
	onClose: () => void;
	/** The stage was saved (and linked); `linked` is how many activities were added. */
	onSaved: (stageId: string, linked: number) => void;
}

type SaveStep = 'save' | 'link';

export default function StageStep({
	mode,
	organizationId,
	process,
	stage,
	onClose,
	onSaved,
}: StageStepProps) {
	const { t } = useTranslation();
	// Focus opens on the link box of a process that already happened, else on the name.
	const { containerRef, focusRef } = useFirstFieldFocus(
		mode === 'create' && process.alreadyHappened ? 'textarea' : 'input',
	);
	const mintedId = useRef(mintStageId());
	// The new stage exists once its save succeeded; a retry must not save it again.
	const savedRef = useRef(false);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState('');
	const [moveOffer, setMoveOffer] = useState<{ stageNumber: number; stageName: string } | null>(
		null,
	);
	const editing = mode === 'edit' && stage !== undefined;
	const stageId = editing ? stage.stageId : mintedId.current;

	// Once a first try has saved the new stage, the form must not offer it as its own source.
	const formProcess = useMemo(
		() =>
			editing
				? process
				: { ...process, stages: process.stages.filter((s) => s.stageId !== mintedId.current) },
		[editing, process],
	);

	const handleSubmit = async (submit: StageFormSubmit, options: { move: boolean }) => {
		setBusy(true);
		setError('');
		setMoveOffer(null);
		let step: SaveStep = 'save';
		try {
			// A retry after the stage was saved goes straight to the link call.
			if (!savedRef.current) {
				await studioProcessStageSave({
					organizationId,
					processId: process.processId,
					stageId,
					stage: submit.patch,
				});
				savedRef.current = !editing;
			}
			if (!editing && submit.refs.length > 0) {
				step = 'link';
				await studioProcessLinkActivity({
					organizationId,
					processId: process.processId,
					stageId,
					refs: submit.refs,
					move: options.move || undefined,
				});
			}
			onSaved(stageId, editing ? 0 : submit.refs.length);
		} catch (caught) {
			logError(caught, {
				operation: `StageStep.${step}`,
				organizationId,
				statementId: process.processId,
				metadata: { stageId },
			});
			setBusy(false);
			if (step === 'save') {
				setError(t('Could not save the stage. Please try again.'));

				return;
			}
			const failure = classifyLinkFailure(caught);
			if (failure.kind === 'inOtherStage') {
				const index = process.stages.findIndex((s) => s.stageId === failure.stageId);
				setMoveOffer({
					stageNumber: index + 1,
					stageName: index >= 0 ? process.stages[index].name : '',
				});
			} else if (failure.kind === 'refused') {
				setError(t(refusalKey(failure.reason)));
			} else {
				setError(t('The stage was saved, but the links were not added.'));
			}
		}
	};

	return (
		<SimpleModal
			title={editing ? t('Edit stage') : t('Add stage')}
			onClose={onClose}
			busy={busy}
			size="large"
			initialFocusRef={focusRef}
		>
			<div ref={containerRef}>
				<StageForm
					mode={mode}
					organizationId={organizationId}
					process={formProcess}
					stage={stage}
					busy={busy}
					error={error}
					moveOffer={moveOffer}
					onSubmit={(submit, options) => void handleSubmit(submit, options)}
					onCancel={onClose}
				/>
			</div>
		</SimpleModal>
	);
}
