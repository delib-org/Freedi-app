import { useState } from 'react';
import { STUDIO_PROCESS_MAX_GOAL_CHARS, STUDIO_PROCESS_MAX_NAME_CHARS } from '@freedi/shared-types';
import { useTranslation } from '@freedi/shared-i18n/react';
import { Button, Checkbox, Input } from '@/components/atomic/atoms';
import { studioProcessCreate, studioProcessUpdate } from '@/db/processFunctions';
import { logError } from '@/utils/logError';
import SimpleModal from '../_shared/SimpleModal';
import styles from './ProcessStep.module.scss';
import { useFirstFieldFocus } from './useFirstFieldFocus';

/**
 * The step that names a process and its goal: "New process" (two fields and
 * one tick) and, from the process head's menu, "Edit" (the same two fields).
 * Nothing else is asked: stages come after, on the process.
 *
 * Done: `onDone` gets the process id (the new one on create).
 */

export type ProcessStepProps =
	| {
			mode: 'create';
			organizationId: string;
			onClose: () => void;
			onDone: (processId: string) => void;
	  }
	| {
			mode: 'edit';
			organizationId: string;
			processId: string;
			initialName: string;
			initialGoal: string;
			onClose: () => void;
			onDone: (processId: string) => void;
	  };

export default function ProcessStep(props: ProcessStepProps) {
	const { t } = useTranslation();
	const { containerRef, focusRef } = useFirstFieldFocus<HTMLFormElement>('input');
	const editing = props.mode === 'edit';
	const [name, setName] = useState(editing ? props.initialName : '');
	const [goal, setGoal] = useState(editing ? props.initialGoal : '');
	const [alreadyHappened, setAlreadyHappened] = useState(false);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState('');

	const canSave = name.trim().length > 0 && goal.trim().length > 0 && !busy;

	const save = async () => {
		if (!canSave) return;
		setBusy(true);
		setError('');
		try {
			if (props.mode === 'edit') {
				await studioProcessUpdate({
					organizationId: props.organizationId,
					processId: props.processId,
					patch: { name: name.trim(), goal: goal.trim() },
				});
				props.onDone(props.processId);

				return;
			}
			const { processId } = await studioProcessCreate({
				organizationId: props.organizationId,
				name: name.trim(),
				goal: goal.trim(),
				alreadyHappened,
			});
			props.onDone(processId);
		} catch (caught) {
			logError(caught, {
				operation: `ProcessStep.${props.mode}`,
				organizationId: props.organizationId,
			});
			setError(
				props.mode === 'create'
					? t('Could not create the process. Please try again.')
					: t('Could not save. Please try again.'),
			);
			setBusy(false);
		}
	};

	return (
		<SimpleModal
			title={editing ? t('Edit') : t('New process')}
			onClose={props.onClose}
			busy={busy}
			size="medium"
			initialFocusRef={focusRef}
			footer={
				<>
					<Button text={t('Cancel')} variant="secondary" disabled={busy} onClick={props.onClose} />
					<Button
						text={editing ? t('Save') : t('Create')}
						variant="primary"
						disabled={!canSave}
						loading={busy}
						onClick={() => void save()}
					/>
				</>
			}
		>
			<form
				ref={containerRef}
				className={styles.form}
				onSubmit={(event) => {
					event.preventDefault();
					void save();
				}}
			>
				<Input
					label={t('Process name')}
					value={name}
					onChange={setName}
					maxLength={STUDIO_PROCESS_MAX_NAME_CHARS}
					required
					fullWidth
					disabled={busy}
				/>
				<Input
					as="textarea"
					rows={3}
					label={t('What is the goal of this process?')}
					value={goal}
					onChange={setGoal}
					maxLength={STUDIO_PROCESS_MAX_GOAL_CHARS}
					required
					fullWidth
					disabled={busy}
				/>
				{!editing && (
					<Checkbox
						label={t('This process already happened')}
						checked={alreadyHappened}
						onChange={setAlreadyHappened}
						disabled={busy}
					/>
				)}
				{/* The footer's buttons sit outside the form; this one lets Enter submit it. */}
				<button type="submit" hidden tabIndex={-1} disabled={!canSave} aria-hidden="true" />
				{error && (
					<p className={styles.error} role="alert">
						{error}
					</p>
				)}
			</form>
		</SimpleModal>
	);
}
