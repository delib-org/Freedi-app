import { useState } from 'react';
import { STUDIO_PROCESS_MAX_CLOSING_NOTE_CHARS } from '@freedi/shared-types';
import { useTranslation } from '@freedi/shared-i18n/react';
import { Button, ChoiceGroup, Input } from '@/components/atomic/atoms';
import { studioProcessUpdate } from '@/db/processFunctions';
import { logError } from '@/utils/logError';
import SimpleModal from '../_shared/SimpleModal';
import styles from './ProcessStep.module.scss';
import { useFirstFieldFocus } from './useFirstFieldFocus';

/**
 * "End the process": was the goal reached or not, with one closing line.
 *
 * The goal is quoted, so the question is answered against its own words.
 * Neither choice is chosen in advance and the button waits for one. It is not
 * a danger action (the way back is "Reopen"), so it is not red.
 */

type Outcome = 'goalReached' | 'goalNotReached';

export interface EndProcessStepProps {
	organizationId: string;
	processId: string;
	goal?: string;
	onClose: () => void;
	onEnded: () => void;
}

export default function EndProcessStep({
	organizationId,
	processId,
	goal,
	onClose,
	onEnded,
}: EndProcessStepProps) {
	const { t } = useTranslation();
	const { containerRef, focusRef } = useFirstFieldFocus('[role="radio"]');
	const [outcome, setOutcome] = useState<Outcome | null>(null);
	const [note, setNote] = useState('');
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState('');

	const end = async () => {
		if (!outcome || busy) return;
		setBusy(true);
		setError('');
		try {
			await studioProcessUpdate({
				organizationId,
				processId,
				patch: { status: outcome, closingNote: note.trim() || undefined },
			});
			onEnded();
		} catch (caught) {
			logError(caught, { operation: 'EndProcessStep.end', organizationId, statementId: processId });
			setError(t('Could not save. Please try again.'));
			setBusy(false);
		}
	};

	return (
		<SimpleModal
			title={t('End the process')}
			onClose={onClose}
			busy={busy}
			size="medium"
			initialFocusRef={focusRef}
			footer={
				<>
					<Button text={t('Cancel')} variant="secondary" disabled={busy} onClick={onClose} />
					<Button
						text={t('End the process')}
						variant="primary"
						disabled={!outcome}
						loading={busy}
						onClick={() => void end()}
					/>
				</>
			}
		>
			<div className={styles.form} ref={containerRef}>
				{goal && (
					<p className={styles.goalQuote} dir="auto">
						{goal}
					</p>
				)}
				<ChoiceGroup<Outcome>
					options={[
						{ id: 'goalReached', label: t('process.status.goalReached') },
						{ id: 'goalNotReached', label: t('process.status.goalNotReached') },
					]}
					value={outcome}
					onChange={setOutcome}
					ariaLabel={t('Was the goal reached?')}
					disabled={busy}
				/>
				<Input
					label={t('Closing note')}
					value={note}
					onChange={setNote}
					maxLength={STUDIO_PROCESS_MAX_CLOSING_NOTE_CHARS}
					fullWidth
					disabled={busy}
				/>
				{error && (
					<p className={styles.error} role="alert">
						{error}
					</p>
				)}
			</div>
		</SimpleModal>
	);
}
