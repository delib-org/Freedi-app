import { Link, useParams } from 'react-router-dom';
import { useTranslation } from '@freedi/shared-i18n/react';
import { EmptyState } from '@/components/atomic/atoms';
import { useProcess } from '@/db/process';
import StudioPage from '../_shared/StudioPage';

/**
 * Placeholder of `/orgs/:orgId/processes/:processId`. Batch C1 replaces the
 * contents (head, path, steps); the route and the data hook stay.
 */
export default function Process() {
	const { t } = useTranslation();
	const { orgId = '', processId = '' } = useParams<{ orgId: string; processId: string }>();
	const { data: process, loading, error } = useProcess(orgId, processId);
	const orgHome = `/orgs/${orgId}`;

	if (!loading && !process) {
		return (
			<StudioPage breadcrumb={[{ label: t('Processes'), to: orgHome }]}>
				<EmptyState
					variant="error"
					title={error ? t('Could not load the processes.') : t('Process not found')}
					action={<Link to={orgHome}>{t('Back to processes')}</Link>}
				/>
			</StudioPage>
		);
	}

	return (
		<StudioPage
			breadcrumb={[{ label: t('Processes'), to: orgHome }, { label: process?.name ?? '' }]}
			title={process?.name}
		>
			{loading && <p aria-busy="true">{t('Loading…')}</p>}
			{process?.goal && <p dir="auto">{process.goal}</p>}
			<ol>
				{process?.stages.map((stage) => (
					<li key={stage.stageId}>
						<Link to={`${orgHome}/processes/${processId}/stages/${stage.stageId}`}>
							<bdi>{stage.name}</bdi>
						</Link>
					</li>
				))}
			</ol>
		</StudioPage>
	);
}
