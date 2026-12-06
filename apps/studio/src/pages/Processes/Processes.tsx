import { Link, useParams } from 'react-router-dom';
import { useTranslation } from '@freedi/shared-i18n/react';
import { EmptyState } from '@/components/atomic/atoms';
import { useProcessList } from '@/db/process';
import StudioPage from '../_shared/StudioPage';

/**
 * Placeholder of `/orgs/:orgId` (the Processes list). Batch C1 replaces the
 * contents; the route, the data hook and the page title stay.
 */
export default function Processes() {
	const { t } = useTranslation();
	const { orgId = '' } = useParams<{ orgId: string }>();
	const { data, loading, error } = useProcessList(orgId);

	return (
		<StudioPage breadcrumb={[{ label: t('Processes') }]} title={t('Processes')}>
			{error && <EmptyState variant="error" title={t('Could not load the processes.')} compact />}
			{loading && <p aria-busy="true">{t('Loading…')}</p>}
			<ul>
				{data.map(({ process }) => (
					<li key={process.processId}>
						<Link to={`/orgs/${orgId}/processes/${process.processId}`}>
							<bdi>{process.name}</bdi>
						</Link>
					</li>
				))}
			</ul>
		</StudioPage>
	);
}
