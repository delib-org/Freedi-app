import { useState } from 'react';
import { useTranslation } from '@freedi/shared-i18n/react';
import { Button, Input } from '@/components/atomic/atoms';
import { openAgoraClass } from '@/db/agoraAdminFunctions';
import { CLASS_NAME_MAX_LENGTH, cleanClassNameInput } from '@/lib/classNameInput';
import { logError } from '@/utils/logError';
import ConfirmDialog from '../../AccessRequests/ConfirmDialog';
import SimpleModal from '../../_shared/SimpleModal';
import { callableMessage } from '../../_shared/callableErrors';
import { PencilIcon, TrashIcon } from './ClassIcons';
import adminStyles from '../AdminAgora.module.scss';
import styles from './ClassActions.module.scss';

interface ClassActionsProps {
	classId: string;
	name: string;
	gradeLevel?: string;
	/** After a rename or delete went through (refetch the lists). */
	onChanged: () => void;
	/** After the class was archived (the class page leaves for the school). */
	onArchived?: () => void;
}

type Dialog = 'rename' | 'delete' | null;

/** Rename form: the name the server will accept, nothing else. */
function RenameDialog({
	classId,
	name,
	gradeLevel,
	onDone,
	onClose,
}: {
	classId: string;
	name: string;
	gradeLevel?: string;
	onDone: () => void;
	onClose: () => void;
}) {
	const { t } = useTranslation();
	const [value, setValue] = useState(name);
	const [grade, setGrade] = useState(gradeLevel ?? '');
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState('');
	const cleaned = cleanClassNameInput(value);

	const save = async () => {
		if (!cleaned || busy) return;
		setBusy(true);
		setError('');
		try {
			await openAgoraClass({ action: 'rename', classId, name: cleaned, gradeLevel: grade.trim() });
			onDone();
		} catch (err) {
			logError(err, { operation: 'ClassActions.rename', metadata: { classId } });
			setError(callableMessage(err, t('Could not rename the class. Please try again.')));
			setBusy(false);
		}
	};

	return (
		<SimpleModal title={t('Rename class')} onClose={onClose} busy={busy}>
			<div className={adminStyles.form}>
				<Input
					ariaLabel={t('Class name')}
					placeholder={t('Class name')}
					value={value}
					maxLength={CLASS_NAME_MAX_LENGTH}
					onChange={setValue}
				/>
				<Input
					ariaLabel={t('Grade level')}
					placeholder={t('Grade level')}
					value={grade}
					maxLength={CLASS_NAME_MAX_LENGTH}
					onChange={setGrade}
				/>
				{error && (
					<p className={styles.error} role="alert">
						{error}
					</p>
				)}
				<div className={adminStyles.formActions}>
					<Button text={t('Cancel')} variant="secondary" disabled={busy} onClick={onClose} />
					<Button
						text={busy ? t('Saving…') : t('Save')}
						variant="primary"
						disabled={!cleaned || busy}
						onClick={() => void save()}
					/>
				</div>
			</div>
		</SimpleModal>
	);
}

/**
 * Rename (pencil) and Delete (bin) for one class. Delete only archives: the
 * class's games and results stay, and the school page lists it under
 * "Archived classes" with a Restore action.
 */
export default function ClassActions({
	classId,
	name,
	gradeLevel,
	onChanged,
	onArchived,
}: ClassActionsProps) {
	const { t, tWithParams } = useTranslation();
	const [dialog, setDialog] = useState<Dialog>(null);
	const close = () => setDialog(null);
	const renameLabel = t('Rename');
	const deleteLabel = t('Delete');

	return (
		<>
			<span className={styles.actions}>
				<button
					type="button"
					className={styles.iconButton}
					title={renameLabel}
					aria-label={`${renameLabel}: ${name}`}
					onClick={() => setDialog('rename')}
				>
					<PencilIcon />
				</button>
				<button
					type="button"
					className={`${styles.iconButton} ${styles['iconButton--danger']}`}
					title={deleteLabel}
					aria-label={`${deleteLabel}: ${name}`}
					onClick={() => setDialog('delete')}
				>
					<TrashIcon />
				</button>
			</span>

			{dialog === 'rename' && (
				<RenameDialog
					classId={classId}
					name={name}
					gradeLevel={gradeLevel}
					onClose={close}
					onDone={() => {
						close();
						onChanged();
					}}
				/>
			)}
			{dialog === 'delete' && (
				<ConfirmDialog
					title={tWithParams('Delete the class {{name}}?', { name })}
					message={t(
						'The class moves to “Archived classes”. Its games and results are kept, and you can restore the class at any time.',
					)}
					confirmText={deleteLabel}
					operation="ClassActions.archive"
					onClose={close}
					onConfirm={async () => {
						await openAgoraClass({ action: 'archive', classId });
						close();
						onChanged();
						onArchived?.();
					}}
				/>
			)}
		</>
	);
}
