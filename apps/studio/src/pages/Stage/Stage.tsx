import { Link, useParams } from 'react-router-dom';
import { useTranslation } from '@freedi/shared-i18n/react';
import { EmptyState } from '@/components/atomic/atoms';
import { useProcess, useStageActivities } from '@/db/process';
import StudioPage from '../_shared/StudioPage';

/**
 * Placeholder of `/orgs/:orgId/processes/:processId/stages/:stageId`
 * (`?activity=` opens the activity panel). Batch C2 replaces the contents; the
 * route and the data hooks stay.
 */
export default function Stage() {
	const { t } = useTranslation();
	const {
		orgId = '',
		processId = '',
		stageId = '',
	} = useParams<{ orgId: string; processId: string; stageId: string }>();
	const { data: process, loading } = useProcess(orgId, processId);
	const stage = process?.stages.find((candidate) => candidate.stageId === stageId) ?? null;
	const { items } = useStageActivities(orgId, stage);
	const processHref = `/orgs/${orgId}/processes/${processId}`;

	if (!loading && !stage) {
		return (
			<StudioPage breadcrumb={[{ label: t('Processes'), to: `/orgs/${orgId}` }]}>
				<EmptyState
					variant="error"
					title={t('Stage not found')}
					action={<Link to={processHref}>{t('Back to the process')}</Link>}
				/>
			</StudioPage>
		);
	}

	return (
		<StudioPage
			breadcrumb={[
				{ label: t('Processes'), to: `/orgs/${orgId}` },
				{ label: process?.name ?? '', to: processHref },
				{ label: stage?.name ?? '' },
			]}
			title={stage?.name}
		>
			{loading && <p aria-busy="true">{t('Loading…')}</p>}
			<ul>
				{items.map((item) => (
					<li key={item.activityId}>
						<bdi>{item.label ? `${item.label} · ${item.title}` : item.title}</bdi>
					</li>
				))}
			</ul>
		</StudioPage>
	);
}
