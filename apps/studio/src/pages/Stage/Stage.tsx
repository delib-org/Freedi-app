import { useParams } from 'react-router-dom';
import { useTranslation } from '@freedi/shared-i18n/react';
import { ProcessHead } from '@/components/atomic/molecules/ProcessHead';
import { useProcess } from '@/db/process';
import StudioPage from '../_shared/StudioPage';
import StageView from './StageView';
import styles from './Stage.module.scss';

/**
 * `/orgs/:orgId/processes/:processId/stages/:stageId` (`?activity=:aId` opens
 * the activity panel). On a phone the stage is a full screen under the process
 * head; the head's name leads back to the process. The body is `StageView`, so
 * the wide layout can host it beside the path.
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
	const processHref = `/orgs/${orgId}/processes/${processId}`;

	return (
		<StudioPage
			breadcrumb={[
				{ label: t('Processes'), to: `/orgs/${orgId}` },
				{ label: process?.name ?? '', to: processHref },
				{ label: stage?.name ?? '' },
			]}
		>
			{process && (
				<ProcessHead
					variant="stage"
					name={process.name}
					goal={process.goal}
					status={process.status}
					backTo={processHref}
					backLabel={t('Back to the process')}
				/>
			)}
			<div className={styles.body}>
				<StageView orgId={orgId} process={process} loading={loading} stageId={stageId} />
			</div>
		</StudioPage>
	);
}
