import { useCallback, useEffect, useState } from 'react';
import type { AccessRequestRow } from '@freedi/shared-types';
import { useTranslation } from '@freedi/shared-i18n/react';
import { listAccessRequests } from '@/db/agoraAccess';
import { logError } from '@/utils/logError';
import RequestRow from '../../AccessRequests/RequestRow';
import styles from '../AdminAgora.module.scss';
import { LoadError } from './LoadState';

/**
 * People who opened this school's sign-up link and wait for an answer. Shown
 * on the school itself, next to the link that brought them: someone invited at
 * one address who signs in with another lands here, not among the teachers.
 * Renders nothing when nobody waits.
 */
export default function WaitingRequests({
	schoolId,
	onApproved,
}: {
	schoolId: string;
	onApproved: () => void;
}) {
	const { t } = useTranslation();
	const [rows, setRows] = useState<AccessRequestRow[]>([]);
	const [error, setError] = useState<Error | null>(null);
	const [tick, setTick] = useState(0);
	const reload = useCallback(() => setTick((n) => n + 1), []);

	useEffect(() => {
		let alive = true;
		setError(null);
		listAccessRequests('pending', schoolId)
			.then((response) => {
				if (alive) setRows(response.requests);
			})
			.catch((err: unknown) => {
				logError(err, { operation: 'WaitingRequests.list', metadata: { schoolId } });
				if (alive) setError(err instanceof Error ? err : new Error(String(err)));
			});

		return () => {
			alive = false;
		};
	}, [schoolId, tick]);

	// An admin reaching another school keeps this component mounted
	useEffect(() => setRows([]), [schoolId]);

	if (error) return <LoadError error={error} onRetry={reload} />;
	if (rows.length === 0) return null;

	return (
		<section className={styles.invites} aria-label={t('Access requests')}>
			<h2 className={styles.sectionTitle}>{t('Access requests')}</h2>
			<ul className={styles.inviteList}>
				{rows.map((row) => (
					<RequestRow
						key={row.requestId}
						row={row}
						base="/admin/schools"
						isAdmin
						canDecide
						schools={[]}
						onDecided={(decision) => {
							reload();
							if (decision === 'approved') onApproved();
						}}
					/>
				))}
			</ul>
		</section>
	);
}
