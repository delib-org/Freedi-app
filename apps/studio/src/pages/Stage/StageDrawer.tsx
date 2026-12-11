import { useMemo, useState, type FC } from 'react';
import { ActivityType } from '@freedi/shared-types';
import { deriveActivities } from '@freedi/event-core';
import { useTranslation } from '@freedi/shared-i18n/react';
import { activityUrlResolver } from '@/config';
import { useQuestionProgressByIds } from '@/db/orgActivities';
import type { StageActivityView } from '@/db/processActivities';
import { useScheduledActionsByTop } from '@/db/scheduledActions';
import { archiveStatement } from '@/db/statements';
import { studioHrefsOf } from '@/process/activityHrefs';
import ConfirmDialog from '../_activity/ConfirmDialog';
import DashboardDrawer from '../_activity/DashboardDrawer';

/**
 * The activity panel of a stage (`?activity=<id>`): the existing
 * `DashboardDrawer` (state, share, timed actions), fed with the activities of
 * THIS stage. Linked activities are never reordered from here, and archiving
 * asks first, after the panel has closed (no nested dialogs).
 */

export interface StageDrawerProps {
	orgId: string;
	/** The process (its top question): the parent of anything created from the panel. */
	processId: string;
	/** The stage's own address, where the way back and `returnTo` lead. */
	stageHref: string;
	items: StageActivityView[];
	selectedId: string | undefined;
	canManage: boolean;
	onClose: () => void;
	onToast: (message: string) => void;
}

const StageDrawer: FC<StageDrawerProps> = ({
	orgId,
	processId,
	stageHref,
	items,
	selectedId,
	canManage,
	onClose,
	onToast,
}) => {
	const { t } = useTranslation();
	const [archiveId, setArchiveId] = useState<string | null>(null);

	const statements = useMemo(
		() => items.flatMap((item) => (item.statement ? [item.statement] : [])),
		[items],
	);
	const activities = useMemo(() => deriveActivities(statements, activityUrlResolver), [statements]);
	const ids = useMemo(() => statements.map((statement) => statement.statementId), [statements]);
	const { data: progressById } = useQuestionProgressByIds(ids);
	const { data: scheduled } = useScheduledActionsByTop(orgId, processId);
	const selected = activities.find((activity) => activity.statementId === selectedId);
	const processHref = `/orgs/${orgId}/processes/${processId}`;
	const selectedItem = items.find((item) => item.statement?.statementId === selectedId);
	const resultsHref = selectedItem
		? studioHrefsOf(selectedItem.ref, selectedItem.tool, processHref).results
		: undefined;

	return (
		<>
			{selected && (
				<DashboardDrawer
					qId={processId}
					runHref={
						selected.type === ActivityType.join
							? `${processHref}/run/${selected.statementId}`
							: undefined
					}
					resultsHref={resultsHref}
					returnTo={`${window.location.origin}${stageHref}?activity=${selected.statementId}`}
					canReorder={false}
					activity={selected}
					activities={activities}
					progressById={progressById}
					scheduled={scheduled}
					canManage={canManage}
					onClose={onClose}
					onToast={onToast}
					onArchiveRequest={(id) => {
						onClose();
						setArchiveId(id);
					}}
				/>
			)}
			{canManage && (
				<ConfirmDialog
					isOpen={archiveId !== null}
					title={t('Archive this activity?')}
					text={t('It will disappear from this dashboard and participants will no longer see it.')}
					confirmLabel={t('Archive')}
					danger
					operation="Stage.archiveActivity"
					onConfirm={async () => {
						if (!archiveId) return;
						await archiveStatement(archiveId);
						setArchiveId(null);
						onToast(t('Activity archived'));
					}}
					onCancel={() => setArchiveId(null)}
				/>
			)}
		</>
	);
};

export default StageDrawer;
