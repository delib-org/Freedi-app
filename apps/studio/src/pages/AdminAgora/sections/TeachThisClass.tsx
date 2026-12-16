import { useState } from 'react';
import type { OpenClassRequest } from '@freedi/shared-types';
import { useTranslation } from '@freedi/shared-i18n/react';
import { useAuth } from '@/auth/AuthContext';
import { openAgoraClass } from '@/db/agoraAdminFunctions';
import { classHomeUrl } from '@/utils/activityLinks';
import { logError } from '@/utils/logError';
import { Button } from '@/components/atomic/atoms';
import styles from '../AdminAgora.module.scss';

interface TeachThisClassProps {
	classId: string;
	teacherIds: string[];
	onChanged: () => void;
}

/**
 * A system admin joins any class as one of its teachers; from then on Class
 * offers it to them when they start a lesson. The last teacher cannot leave
 * (the server refuses it too), so leaving shows only beside another teacher.
 */
export default function TeachThisClass({ classId, teacherIds, onChanged }: TeachThisClassProps) {
	const { t } = useTranslation();
	const { user } = useAuth();
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState('');
	const teaches = user !== null && teacherIds.includes(user.uid);

	const change = async (action: Extract<OpenClassRequest['action'], 'teach' | 'stopTeaching'>) => {
		setBusy(true);
		setError('');
		try {
			await openAgoraClass({ action, classId });
			onChanged();
		} catch (err) {
			logError(err, { operation: 'TeachThisClass.change', metadata: { classId, action } });
			setError(t("Could not change the class's teachers. Please try again."));
		} finally {
			setBusy(false);
		}
	};

	return (
		<div className={styles.assign}>
			{teaches ? (
				<>
					<p className={styles.meta}>
						{t(
							'You teach this class. In WizCol Class you can create lesson plans and start lessons with it.',
						)}
					</p>
					<a
						href={classHomeUrl()}
						target="_blank"
						rel="noopener noreferrer"
						className="button button--primary"
					>
						{t('Open in Class')}
					</a>
					{teacherIds.length > 1 && (
						<Button
							text={t('Stop teaching this class')}
							variant="secondary"
							disabled={busy}
							onClick={() => void change('stopTeaching')}
						/>
					)}
				</>
			) : (
				<Button
					text={t('Teach this class')}
					variant="secondary"
					disabled={busy}
					onClick={() => void change('teach')}
				/>
			)}
			{error && (
				<p className={styles.error} role="alert">
					{error}
				</p>
			)}
		</div>
	);
}
