import { useCallback, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import type { StudioProcess, StudioProcessStage } from '@freedi/shared-types';
import { useTranslation } from '@freedi/shared-i18n/react';
import { Button } from '@/components/atomic/atoms/Button';
import { EmptyState } from '@/components/atomic/atoms/EmptyState';
import { Skeleton } from '@/components/atomic/atoms/Skeleton';
import { ProcessHead, type ProcessHeadMenuItem } from '@/components/atomic/molecules/ProcessHead';
import type { StageRowMenuItem } from '@/components/atomic/molecules/StageRow';
import { ProcessPath } from '@/components/atomic/organisms/ProcessPath';
import { useOrgActivity } from '@/db/orgActivities';
import { useProcess } from '@/db/process';
import { useOrg } from '@/org/OrgContext';
import ConfirmDialog from '../_activity/ConfirmDialog';
import PlanRatingCard, { hasRatedPlan } from '../_activity/PlanRatingCard';
import { useStatusToast } from '../_activity/StatusToast';
import EndProcessStep from '../_process/EndProcessStep';
import ProcessStep from '../_process/ProcessStep';
import StageStep from '../_process/StageStep';
import StudioPage from '../_shared/StudioPage';
import ProcessShareModals from './ProcessShareModals';
import { isStageEmpty, useProcessActions } from './useProcessActions';
import styles from './Process.module.scss';

/** What is open over the process screen, if anything. */
type Dialog =
	| { kind: 'edit' }
	| { kind: 'end' }
	| { kind: 'share' }
	| { kind: 'update' }
	| { kind: 'archive' }
	| { kind: 'stage'; mode: 'create' }
	| { kind: 'stage'; mode: 'edit'; stageId: string }
	| { kind: 'removeStage'; stageId: string }
	| null;

const PLACEHOLDER_ROWS = 4;
const PLACEHOLDER_ROW_HEIGHT = 48;

interface ProcessBodyProps {
	orgId: string;
	process: StudioProcess;
	canManage: boolean;
	/** The top question is a linked item (archiving it cannot be undone). */
	linkedTop: boolean;
}

/** The head, the path and the steps over them. */
function ProcessBody({ orgId, process, canManage, linkedTop }: ProcessBodyProps) {
	const { t, tWithParams } = useTranslation();
	const navigate = useNavigate();
	const [searchParams, setSearchParams] = useSearchParams();
	const { toast, show: showToast } = useStatusToast();
	const [openDialog, setDialog] = useState<Dialog>(null);
	// The Stage screen links here with `?editStage=<stageId>`; an unknown id is ignored.
	const editStageId = canManage ? searchParams.get('editStage') : null;
	const dialog: Dialog =
		openDialog ??
		(editStageId && process.stages.some((stage) => stage.stageId === editStageId)
			? { kind: 'stage', mode: 'edit', stageId: editStageId }
			: null);
	const actions = useProcessActions({ process, onToast: showToast });
	const orgHome = `/orgs/${orgId}`;
	const processHref = `${orgHome}/processes/${process.processId}`;
	const stageHref = useCallback(
		(stageId: string) => `${processHref}/stages/${stageId}`,
		[processHref],
	);

	// One-time AI plan rating, right after a build (`?rate=<sessionId>`).
	const rateSessionId = searchParams.get('rate');
	const showRating = canManage && Boolean(rateSessionId) && !hasRatedPlan(rateSessionId ?? '');
	const dismissRating = () =>
		setSearchParams(
			(previous) => {
				const next = new URLSearchParams(previous);
				next.delete('rate');

				return next;
			},
			{ replace: true },
		);

	const ended = process.status === 'goalReached' || process.status === 'goalNotReached';
	const openStep = (next: Dialog) => setDialog(next);

	const headMenu = useMemo<ProcessHeadMenuItem[]>(
		() => [
			{ id: 'edit', label: t('Edit'), onSelect: () => openStep({ kind: 'edit' }) },
			{ id: 'share', label: t('Share'), onSelect: () => openStep({ kind: 'share' }) },
			{ id: 'update', label: t('Send update'), onSelect: () => openStep({ kind: 'update' }) },
			{
				id: 'plan',
				label: t('Plan with AI'),
				onSelect: () => navigate(`${processHref}/plan`),
			},
			ended
				? { id: 'reopen', label: t('Reopen'), onSelect: () => void actions.reopen() }
				: { id: 'end', label: t('End the process'), onSelect: () => openStep({ kind: 'end' }) },
			{ id: 'archive', label: t('Archive process'), onSelect: () => openStep({ kind: 'archive' }) },
		],
		[t, navigate, processHref, ended, actions],
	);

	const rowMenu = useCallback(
		(stage: StudioProcessStage, index: number): StageRowMenuItem[] => [
			{
				id: 'edit',
				label: t('Edit stage'),
				onSelect: () => openStep({ kind: 'stage', mode: 'edit', stageId: stage.stageId }),
			},
			{
				id: 'up',
				label: t('Move up'),
				disabled: index === 0,
				onSelect: () => void actions.moveStage(stage.stageId, -1),
			},
			{
				id: 'down',
				label: t('Move down'),
				disabled: index === process.stages.length - 1,
				onSelect: () => void actions.moveStage(stage.stageId, 1),
			},
			{
				id: 'skip',
				label: t('Skip this stage'),
				disabled: stage.state === 'skipped',
				onSelect: () => void actions.skipStage(stage),
			},
			{
				id: 'remove',
				label: t('Remove stage'),
				onSelect: () =>
					isStageEmpty(process, stage)
						? void actions.removeEmptyStage(stage)
						: openStep({ kind: 'removeStage', stageId: stage.stageId }),
			},
		],
		[t, actions, process],
	);

	const closeDialog = () => {
		setDialog(null);
		if (!searchParams.has('editStage')) return;
		setSearchParams(
			(previous) => {
				const next = new URLSearchParams(previous);
				next.delete('editStage');

				return next;
			},
			{ replace: true },
		);
	};
	const editedStage =
		dialog?.kind === 'stage' && dialog.mode === 'edit'
			? process.stages.find((stage) => stage.stageId === dialog.stageId)
			: undefined;
	const removedStage =
		dialog?.kind === 'removeStage'
			? process.stages.find((stage) => stage.stageId === dialog.stageId)
			: undefined;

	return (
		<StudioPage breadcrumb={[{ label: t('Processes'), to: orgHome }, { label: process.name }]}>
			<div className={styles.page}>
				<ProcessHead
					name={process.name}
					goal={process.goal}
					status={process.status}
					variant="process"
					backTo={orgHome}
					backLabel={t('Back to processes')}
					menuItems={canManage ? headMenu : undefined}
					onAddGoal={canManage ? actions.addGoal : undefined}
				/>

				{showRating && rateSessionId && (
					<PlanRatingCard sessionId={rateSessionId} onDone={dismissRating} />
				)}

				<ProcessPath
					stages={process.stages}
					status={process.status}
					closingNote={process.closingNote}
					stageHref={stageHref}
					canManage={canManage}
					onAddStage={() => openStep({ kind: 'stage', mode: 'create' })}
					onPlanWithAI={() => navigate(`${processHref}/plan`)}
					onEnd={() => openStep({ kind: 'end' })}
					onReopen={() => void actions.reopen()}
					rowMenu={rowMenu}
				/>
			</div>

			{canManage && dialog?.kind === 'edit' && (
				<ProcessStep
					mode="edit"
					organizationId={orgId}
					processId={process.processId}
					initialName={process.name}
					initialGoal={process.goal ?? ''}
					onClose={closeDialog}
					onDone={() => {
						closeDialog();
						showToast(t('Saved'));
					}}
				/>
			)}

			{canManage && dialog?.kind === 'end' && (
				<EndProcessStep
					organizationId={orgId}
					processId={process.processId}
					goal={process.goal}
					onClose={closeDialog}
					onEnded={() => {
						closeDialog();
						showToast(t('The process has ended.'));
					}}
				/>
			)}

			{canManage && dialog?.kind === 'stage' && (dialog.mode === 'create' || editedStage) && (
				<StageStep
					mode={dialog.mode}
					organizationId={orgId}
					process={process}
					stage={editedStage}
					onClose={closeDialog}
					onSaved={(stageId, linked) => {
						const landOnStage = dialog.mode === 'create' && process.alreadyHappened === true;
						closeDialog();
						// Several activities were added at once: the stage opens with their labels
						// ready to type, the first field in focus and Enter moving down the list.
						if (landOnStage) {
							navigate(linked > 1 ? `${stageHref(stageId)}?labels=1` : stageHref(stageId));
						}
					}}
				/>
			)}

			{canManage && (dialog?.kind === 'share' || dialog?.kind === 'update') && (
				<ProcessShareModals
					which={dialog.kind}
					processId={process.processId}
					processName={process.name}
					onClose={closeDialog}
					onSent={(count) => {
						closeDialog();
						showToast(tWithParams('Sent to {{count}} people', { count }));
					}}
				/>
			)}

			{canManage && (
				<>
					<ConfirmDialog
						isOpen={dialog?.kind === 'archive'}
						title={t('Archive this process?')}
						text={
							linkedTop
								? t(
										'The process will be hidden. An activity linked from another place is given back, and this cannot be undone.',
									)
								: t('The process will be hidden.')
						}
						confirmLabel={t('Archive process')}
						danger
						operation="Process.archive"
						onConfirm={async () => {
							await actions.archive();
							navigate(orgHome);
						}}
						onCancel={closeDialog}
					/>
					<ConfirmDialog
						isOpen={removedStage !== undefined}
						title={t('Remove this stage?')}
						text={t('The activities stay in their apps, and later stages lose this source.')}
						confirmLabel={t('Remove stage')}
						danger
						operation="Process.removeStage"
						onConfirm={async () => {
							if (removedStage) await actions.removeStage(removedStage);
							closeDialog();
						}}
						onCancel={closeDialog}
					/>
				</>
			)}

			{toast}
		</StudioPage>
	);
}

/** `/orgs/:orgId/processes/:processId` — the goal, the status and every stage in order. */
function ProcessScreen({ onRetry }: { onRetry: () => void }) {
	const { t } = useTranslation();
	const { orgId = '', processId = '' } = useParams<{ orgId: string; processId: string }>();
	const { canManage } = useOrg();
	const { data: process, loading, error } = useProcess(orgId, processId, canManage);
	const link = useOrgActivity(orgId, processId);
	const orgHome = `/orgs/${orgId}`;

	if (loading) {
		return (
			<StudioPage breadcrumb={[{ label: t('Processes'), to: orgHome }]}>
				<div className={styles.page} aria-busy="true">
					<Skeleton variant="title" width="60%" />
					<Skeleton variant="text" width="80%" />
					{Array.from({ length: PLACEHOLDER_ROWS }, (_, index) => (
						<Skeleton key={index} variant="text" height={PLACEHOLDER_ROW_HEIGHT} />
					))}
				</div>
			</StudioPage>
		);
	}

	if (!process) {
		return (
			<StudioPage breadcrumb={[{ label: t('Processes'), to: orgHome }]}>
				<EmptyState
					variant="error"
					icon="🔍"
					title={error ? t('Could not load the processes.') : t('Process not found')}
					action={
						error ? (
							<Button text={t('Try again')} variant="secondary" onClick={onRetry} />
						) : (
							<Link className="button button--secondary" to={orgHome}>
								{t('Back to processes')}
							</Link>
						)
					}
				/>
			</StudioPage>
		);
	}

	return (
		<ProcessBody
			orgId={orgId}
			process={process}
			canManage={canManage}
			linkedTop={link.data !== null}
		/>
	);
}

export default function Process() {
	// A new key remounts the screen, which re-subscribes: that is "try again".
	const [attempt, setAttempt] = useState(0);

	return <ProcessScreen key={attempt} onRetry={() => setAttempt((count) => count + 1)} />;
}
