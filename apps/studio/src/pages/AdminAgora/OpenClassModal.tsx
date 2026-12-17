import { useState } from 'react';
import { useTranslation } from '@freedi/shared-i18n/react';
import type { OpenClassResponse } from '@freedi/shared-types';
import { Button, Checkbox, Input } from '@/components/atomic/atoms';
import { openAgoraClass } from '@/db/agoraAdminFunctions';
import { logError } from '@/utils/logError';
import { classHomeUrl } from '@/utils/activityLinks';
import SimpleModal from '../_shared/SimpleModal';
import styles from './AdminAgora.module.scss';

interface OpenClassModalProps {
	schoolId: string;
	onClose: () => void;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * System-admin dialog: open a class under a school, optionally assigning its
 * first teacher by email and teaching it themselves. Shows the persistent class code once created —
 * that code is what students claim their roster spot with.
 */
export default function OpenClassModal({ schoolId, onClose }: OpenClassModalProps) {
	const { t, tWithParams } = useTranslation();
	const [name, setName] = useState('');
	const [gradeLevel, setGradeLevel] = useState('');
	const [teacherEmail, setTeacherEmail] = useState('');
	const [teachMyself, setTeachMyself] = useState(true);
	const [submitting, setSubmitting] = useState(false);
	const [error, setError] = useState('');
	const [opened, setOpened] = useState<OpenClassResponse | null>(null);

	const email = teacherEmail.trim().toLowerCase();
	const canSubmit =
		name.trim().length > 0 && (email === '' || EMAIL_PATTERN.test(email)) && !submitting;

	const handleCreate = async () => {
		if (!canSubmit) return;
		setSubmitting(true);
		setError('');
		try {
			const result = await openAgoraClass({
				action: 'create',
				schoolId,
				name: name.trim(),
				...(gradeLevel.trim() ? { gradeLevel: gradeLevel.trim() } : {}),
				...(email ? { teacherEmail: email } : {}),
				teachMyself,
			});
			setOpened(result);
		} catch (err) {
			logError(err, { operation: 'OpenClassModal.create' });
			setError(t('Could not open the class. Please try again.'));
			setSubmitting(false);
		}
	};

	if (opened) {
		return (
			<SimpleModal title={t('Class opened')} onClose={onClose}>
				<div className={styles.form}>
					<p>{t('Students claim their roster spot with this class code:')}</p>
					<code className={styles.bigCode}>{opened.classCode}</code>
					{opened.teacherNotFound && (
						<p className={styles.meta} role="status">
							{tWithParams(
								'No one has signed in with {{email}} yet, so the class opened with you as its teacher. Invite them under “Teachers of this school”; after they join, assign them to the class.',
								{ email },
							)}
						</p>
					)}
					<div className={styles.formActions}>
						<Button
							text={t('Done')}
							variant={opened.adminTeaches ? 'secondary' : 'primary'}
							onClick={onClose}
						/>
						{opened.adminTeaches && (
							<a
								href={classHomeUrl()}
								target="_blank"
								rel="noopener noreferrer"
								className="button button--primary"
							>
								{t('Open in Class')}
							</a>
						)}
					</div>
				</div>
			</SimpleModal>
		);
	}

	return (
		<SimpleModal title={t('New class')} onClose={onClose}>
			<div className={styles.form}>
				<Input
					ariaLabel={t('Class name')}
					placeholder={t('Class name')}
					value={name}
					onChange={setName}
				/>
				<Input
					ariaLabel={t('Grade level')}
					placeholder={t('Grade level')}
					value={gradeLevel}
					onChange={setGradeLevel}
				/>
				<Input
					type="email"
					ariaLabel={t('Teacher email')}
					placeholder={t('Teacher email (optional)')}
					value={teacherEmail}
					onChange={setTeacherEmail}
				/>
				<Checkbox
					label={t('I will teach this class')}
					checked={teachMyself}
					onChange={setTeachMyself}
				/>
				{error && <p className={styles.error}>{error}</p>}
				<div className={styles.formActions}>
					<Button text={t('Cancel')} variant="secondary" onClick={onClose} />
					<Button
						text={submitting ? t('Opening…') : t('Create class')}
						variant="primary"
						disabled={!canSubmit}
						onClick={() => void handleCreate()}
					/>
				</div>
			</div>
		</SimpleModal>
	);
}
