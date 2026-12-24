import { useState, type FC } from 'react';
import type { ExportFormat } from '@freedi/shared-types';
import { buildExportFile } from '@freedi/shared-utils';
import { useTranslation } from '@freedi/shared-i18n/react';
import { PopMenu, type PopMenuItem } from '@/components/atomic/molecules/PopMenu';
import { studioActivityExport } from '@/db/processFunctions';
import { logError } from '@/utils/logError';
import styles from './ExportMenu.module.scss';

/**
 * "Export" on one question: the Main app's admin file (JSON or CSV), built
 * from what the server read, hidden answers included, whatever the lens.
 * Shown to organization owners and admins only.
 */

export interface ExportMenuProps {
	orgId: string;
	processId: string;
	activityId: string;
	questionId: string;
}

type ExportStatus =
	| { kind: 'idle' }
	| { kind: 'busy' }
	| { kind: 'done'; count: number }
	| { kind: 'error'; denied: boolean };

function isPermissionDenied(error: unknown): boolean {
	return (
		typeof error === 'object' &&
		error !== null &&
		'code' in error &&
		String((error as { code: unknown }).code).endsWith('permission-denied')
	);
}

const ExportMenu: FC<ExportMenuProps> = ({ orgId, processId, activityId, questionId }) => {
	const { t, tWithParams } = useTranslation();
	const [status, setStatus] = useState<ExportStatus>({ kind: 'idle' });

	const run = async (format: ExportFormat) => {
		setStatus({ kind: 'busy' });
		try {
			const result = await studioActivityExport({
				organizationId: orgId,
				processId,
				activityId,
				questionId,
			});
			buildExportFile(result, format, result.meta);
			setStatus({ kind: 'done', count: result.meta.total });
		} catch (error) {
			logError(error, {
				operation: 'ActivityResults.export',
				organizationId: orgId,
				statementId: questionId,
				metadata: { processId, activityId, format },
			});
			setStatus({ kind: 'error', denied: isPermissionDenied(error) });
		}
	};

	const items: PopMenuItem[] = [
		{ id: 'json', label: t('Export JSON'), onSelect: () => void run('json') },
		{ id: 'csv', label: t('Export CSV'), onSelect: () => void run('csv') },
	];
	const message =
		status.kind === 'busy'
			? t('Exporting...')
			: status.kind === 'done'
				? tWithParams('Exported {{count}} items', { count: status.count })
				: status.kind === 'error'
					? status.denied
						? t("Only the organization's admins can export")
						: t('Could not export. Try again.')
					: '';

	return (
		<div className={styles.export}>
			<PopMenu
				variant="pill"
				ariaLabel={t('Export')}
				trigger={<span className={styles.trigger}>{t('Export')}</span>}
				items={items}
			/>
			<span className={styles.hint}>
				{t('Every answer and comment, hidden ones included, whatever the lens')}
			</span>
			<span className={styles.message} role="status" aria-live="polite">
				{message}
			</span>
		</div>
	);
};

export default ExportMenu;
