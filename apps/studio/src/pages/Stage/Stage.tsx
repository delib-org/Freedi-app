import { useParams } from 'react-router-dom';
import { useTranslation } from '@freedi/shared-i18n/react';
import { ProcessHead } from '@/components/atomic/molecules/ProcessHead';
import { ProcessPath } from '@/components/atomic/organisms/ProcessPath';
import { useProcess } from '@/db/process';
import { useOrg } from '@/org/OrgContext';
import StudioPage from '../_shared/StudioPage';
import StageView from './StageView';
import styles from './Stage.module.scss';

/**
 * `/orgs/:orgId/processes/:processId/stages/:stageId` (`?activity=:aId` opens
 * the activity panel). On a phone the stage is a full screen under the process
 * head; the head's name leads back to the process. On a wide screen the compact
 * path (node, number, name, now/next) stands beside the stage, so moving to
 * the stage before or after is one tap, not a trip through the process.
 */
export default function Stage() {
	const { t } = useTranslation();
	const {
		orgId = '',
		processId = '',
		stageId = '',
	} = useParams<{ orgId: string; processId: string; stageId: string }>();
	const { canManage } = useOrg();
	const { data: process, loading } = useProcess(orgId, processId, canManage);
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
				<div className={styles.layout}>
					{process && (
						<aside className={styles.path} aria-label={t('Stages')}>
							<ProcessPath
								compact
								stages={process.stages}
								status={process.status}
								stageHref={(id) => `${processHref}/stages/${id}`}
								selectedStageId={stageId}
								scrollToNow={false}
							/>
						</aside>
					)}
					<div className={styles.stage}>
						<StageView orgId={orgId} process={process} loading={loading} stageId={stageId} />
					</div>
				</div>
			</div>
		</StudioPage>
	);
}
