import { useState } from 'react';
import type { AgoraClass } from '@freedi/shared-types';
import { useTranslation } from '@freedi/shared-i18n/react';
import { openAgoraClass } from '@/db/agoraAdminFunctions';
import { logError } from '@/utils/logError';
import { callableMessage } from '../../_shared/callableErrors';
import { ArchiveIcon, RestoreIcon } from './ClassIcons';
import styles from './ClassActions.module.scss';

/**
 * The school's archived classes, folded away until opened. Restoring one puts
 * it back in the main list with its roster, games and results as they were.
 */
export default function ArchivedClasses({
	classes,
	onChanged,
}: {
	classes: AgoraClass[];
	onChanged: () => void;
}) {
	const { t, tWithParams } = useTranslation();
	const [busyId, setBusyId] = useState('');
	const [error, setError] = useState('');

	if (classes.length === 0) return null;

	const restore = async (classId: string) => {
		if (busyId) return;
		setBusyId(classId);
		setError('');
		try {
			await openAgoraClass({ action: 'restore', classId });
			onChanged();
		} catch (err) {
			logError(err, { operation: 'ArchivedClasses.restore', metadata: { classId } });
			setError(callableMessage(err, t('Could not restore the class. Please try again.')));
		} finally {
			setBusyId('');
		}
	};

	return (
		<details className={styles.archived}>
			<summary className={styles.archivedSummary}>
				<ArchiveIcon /> {tWithParams('Archived classes ({{count}})', { count: classes.length })}
			</summary>
			<ul className={styles.archivedList}>
				{classes.map((agoraClass) => {
					const label = `${agoraClass.name}${agoraClass.gradeLevel ? ` · ${agoraClass.gradeLevel}` : ''}`;

					return (
						<li key={agoraClass.classId} className={styles.archivedRow}>
							<p className={styles.archivedName}>{label}</p>
							<button
								type="button"
								className={styles.iconButton}
								title={t('Restore')}
								aria-label={`${t('Restore')}: ${label}`}
								disabled={busyId !== ''}
								onClick={() => void restore(agoraClass.classId)}
							>
								<RestoreIcon />
							</button>
						</li>
					);
				})}
			</ul>
			{error && (
				<p className={styles.error} role="alert">
					{error}
				</p>
			)}
		</details>
	);
}
