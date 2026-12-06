import { useCallback, useMemo, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ActivityType, type ScheduledAction } from '@freedi/shared-types';
import { useTranslation } from '@freedi/shared-i18n/react';
import { Button } from '@/components/atomic/atoms/Button';
import { EmptyState } from '@/components/atomic/atoms/EmptyState';
import { Skeleton } from '@/components/atomic/atoms/Skeleton';
import { ActivityBoard } from '@/components/atomic/molecules/ActivityBoard';
import { activityUrlResolver } from '@/config';
import { useOrgActivity, useQuestionProgressByIds } from '@/db/orgActivities';
import { sumProgress } from '@/db/progress';
import { useScheduledActionsByTop } from '@/db/scheduledActions';
import { archiveStatement, questionStatusToRunState } from '@/db/statements';
import { useOrg } from '@/org/OrgContext';
import { logError } from '@/utils/logError';
import StudioPage from '@/pages/_shared/StudioPage';
import { useOnboarding } from '@/pages/_shared/useOnboarding';
import { useQuestionDashboardData } from './useQuestionDashboardData';
import { useStatusWithUndo } from '../_activity/useStatusWithUndo';
import AddActivityModal from '../_activity/AddActivityModal';
import ConfirmDialog from '../_activity/ConfirmDialog';
import DashboardDrawer from '../_activity/DashboardDrawer';
import EditQuestionModal from './components/EditQuestionModal';
import EditScheduledActionModal from '../_activity/EditScheduledActionModal';
import EmptyActivities from './components/EmptyActivities';
import LinkedSurveyCard from './components/LinkedSurveyCard';
import HomePreview from '../_activity/HomePreview';
import PlanRatingCard, { hasRatedPlan } from '../_activity/PlanRatingCard';
import QuestionHeader from './components/QuestionHeader';
import ScheduledTimeline from '../_activity/ScheduledTimeline';
import SendUpdateModal from '../_activity/SendUpdateModal';
import ShareModal from '../_activity/ShareModal';
import { useStatusToast } from '../_activity/StatusToast';
import styles from './QuestionDashboard.module.scss';

/**
 * QuestionDashboard — one top question: roll-up header, activity board,
 * facilitate drawer (`?activity=<id>`), and the add / share / update modals.
 * Superseded by the Process screen (C1 deletes this file); no route points here any more.
 */
type DashboardModal = 'add' | 'share' | 'update' | 'edit' | 'archiveQuestion' | null;

/** Onboarding milestones this page can complete. */
const ONBOARDING_FIRST_ACTIVITY = 2;
const ONBOARDING_SHARED = 3;

export default function QuestionDashboard() {
	const { orgId = '', qId = '' } = useParams<{ orgId: string; qId: string }>();
	const navigate = useNavigate();
	const [searchParams, setSearchParams] = useSearchParams();
	const { t, tWithParams } = useTranslation();
	const { canManage } = useOrg();
	const onboarding = useOnboarding(orgId);
	const changeStatus = useStatusWithUndo();
	const { toast, show: showToast } = useStatusToast();
	const data = useQuestionDashboardData(qId);
	const { question, questionLoading, activities, activitiesLoading, progressById } = data;
	const { data: scheduled } = useScheduledActionsByTop(orgId, qId);
	// Present only when this question was added from elsewhere rather than
	// created here — it carries the name this organization gave it.
	const { data: activity } = useOrgActivity(orgId, qId);

	// A linked question's participation lives on its OWN progress record (and,
	// for a survey, on its sibling questions'). The dashboard's usual totals sum
	// records whose topParentId is this question — descendants it does not have —
	// so a question with real answers would read as "No participants yet".
	const linkedProgressIds = useMemo(
		() => (activity ? (activity.surveyQuestionIds ?? [activity.statementId]) : []),
		[activity],
	);
	const { data: linkedProgress } = useQuestionProgressByIds(linkedProgressIds);
	const headerTotals = activity ? sumProgress(linkedProgress) : data.totals;

	// The usual pill is rolled up from the activities below it. A linked survey
	// has none — it IS the activity — so read its state off the question the way
	// the board card does, rather than reporting a live survey as "not yet open".
	const headerRollup = useMemo(() => {
		if (!activity?.surveyId) return data.rollup;
		const state = questionStatusToRunState(question?.statementSettings?.questionStatus);

		return { state, openCount: state === 'open' ? 1 : 0, total: 1 };
	}, [activity?.surveyId, data.rollup, question?.statementSettings?.questionStatus]);

	const [modal, setModal] = useState<DashboardModal>(null);
	const [addType, setAddType] = useState<ActivityType | undefined>(undefined);
	const [archiveActivityId, setArchiveActivityId] = useState<string | null>(null);
	const [editAction, setEditAction] = useState<ScheduledAction | null>(null);

	// One-time AI plan rating, right after a build (`?rate=<sessionId>`).
	const rateSessionId = searchParams.get('rate');
	const showRating = Boolean(rateSessionId) && !hasRatedPlan(rateSessionId ?? '');
	const planHref = `/orgs/${orgId}/processes/${qId}/plan`;

	const selectedId = searchParams.get('activity') ?? undefined;
	const selected = activities.find((a) => a.statementId === selectedId);
	const orgHome = `/orgs/${orgId}`;

	const selectActivity = useCallback(
		(id: string | null) => {
			setSearchParams(
				(prev) => {
					const next = new URLSearchParams(prev);
					if (id) next.set('activity', id);
					else next.delete('activity');

					return next;
				},
				{ replace: true },
			);
		},
		[setSearchParams],
	);

	const dismissRating = useCallback(() => {
		setSearchParams(
			(prev) => {
				const next = new URLSearchParams(prev);
				next.delete('rate');

				return next;
			},
			{ replace: true },
		);
	}, [setSearchParams]);

	const openAdd = (type?: ActivityType) => {
		setAddType(type);
		setModal('add');
	};

	const handleQuickAction = async (id: string, action: 'open' | 'run') => {
		if (action === 'run') {
			navigate(`${orgHome}/processes/${qId}/run/${id}`);

			return;
		}
		const activity = activities.find((a) => a.statementId === id);
		if (!activity) return;
		try {
			await changeStatus(id, activity.runState, 'open');
		} catch (error) {
			logError(error, { operation: 'QuestionDashboard.quickOpen', statementId: id });
		}
	};

	const handleCreated = (statementId: string, type: ActivityType) => {
		if (activities.length === 0) onboarding.markStep(ONBOARDING_FIRST_ACTIVITY);
		setModal(null);
		if (type === ActivityType.signDocument) {
			// The document is created hidden; its text is written (or pasted)
			// in Sign's editor. The admin comes back here to open it for comment.
			const editor = activityUrlResolver.getAdminLink(ActivityType.signDocument, statementId);
			if (editor) {
				window.location.assign(editor.href);

				return;
			}
		}
		if (type === ActivityType.massConsensus) {
			// The question exists under this top question; the full survey
			// (questions, demographics, logos…) is configured in Crowd survey,
			// which sends the consultant back to this drawer when saved.
			const returnTo = `${window.location.origin}/orgs/${orgId}/processes/${qId}?activity=${statementId}`;
			window.location.assign(
				activityUrlResolver.getNewSurveyLink({
					questionId: statementId,
					parentStatementId: qId,
					returnTo,
				}).href,
			);

			return;
		}
		selectActivity(statementId);
	};

	const handleArchiveQuestion = async () => {
		await archiveStatement(qId);
		navigate(orgHome);
	};

	const handleArchiveActivity = async () => {
		if (!archiveActivityId) return;
		await archiveStatement(archiveActivityId);
		setArchiveActivityId(null);
		showToast(t('Activity archived'));
	};

	// The board name when this organization gave the question one, so the trail
	// reads the same as the card the consultant clicked.
	const boardTitle = activity?.label?.trim() || question?.statement;
	const breadcrumb = [
		{ label: t('Questions'), to: orgHome },
		{ label: boardTitle || t('Question') },
	];

	if (!questionLoading && !question) {
		return (
			<StudioPage breadcrumb={breadcrumb}>
				<EmptyState
					variant="error"
					icon="🔍"
					title={t('Question not found')}
					text={t('It may have been archived, or you may not have access to it.')}
					action={<Button text={t('Back to questions')} onClick={() => navigate(orgHome)} />}
				/>
			</StudioPage>
		);
	}

	return (
		<StudioPage breadcrumb={breadcrumb}>
			<div className={styles.page}>
				{question ? (
					<QuestionHeader
						title={boardTitle ?? question.statement}
						description={question.description}
						rollup={headerRollup}
						totals={headerTotals}
						lastActivityAt={
							data.totals.lastActivity || question.lastChildUpdate || question.lastUpdate
						}
						canManage={canManage}
						onAdd={() => openAdd()}
						onPlanWithAI={() => navigate(planHref)}
						onShare={() => setModal('share')}
						onSendUpdate={() => setModal('update')}
						onEdit={() => setModal('edit')}
						onArchive={() => setModal('archiveQuestion')}
					/>
				) : (
					<div className={styles.headerSkeleton} aria-busy="true">
						<Skeleton variant="title" width="60%" />
						<Skeleton variant="text" width="40%" />
					</div>
				)}

				{showRating && rateSessionId && (
					<PlanRatingCard sessionId={rateSessionId} onDone={dismissRating} />
				)}

				<div className={styles.content}>
					<div className={styles.main}>
						<ActivityBoard
							activities={activities}
							progressById={progressById}
							membersById={data.membersById}
							lastActivityById={data.lastActivityById}
							selectedId={selectedId}
							loading={activitiesLoading}
							readOnly={!canManage}
							onSelect={(id) => selectActivity(id)}
							onQuickAction={(id, action) => void handleQuickAction(id, action)}
							emptyState={
								// A question added as a whole crowd survey has no activity
								// children of its own — the survey IS the activity. Showing
								// "pick an activity type" there would be wrong twice over: it
								// hides the survey, and it invites setting one up again.
								activity?.surveyId ? (
									<LinkedSurveyCard activity={activity} />
								) : (
									<EmptyActivities
										canManage={canManage}
										onPickType={openAdd}
										onPlanWithAI={() => navigate(planHref)}
									/>
								)
							}
						/>
						{(activities.length > 0 || scheduled.length > 0) && (
							<ScheduledTimeline
								actions={scheduled}
								activities={activities}
								questionId={qId}
								questionTitle={question?.statement ?? ''}
								canManage={canManage}
								onSelectActivity={(id) => selectActivity(id)}
								onEdit={setEditAction}
								onPlanWithAI={() => navigate(planHref)}
							/>
						)}
					</div>
					{activities.length > 0 && (
						<HomePreview title={question?.statement ?? ''} activities={activities} />
					)}
				</div>
			</div>

			{selected && (
				<DashboardDrawer
					qId={qId}
					runHref={
						selected.type === ActivityType.join
							? `${orgHome}/processes/${qId}/run/${selected.statementId}`
							: undefined
					}
					returnTo={`${window.location.origin}${orgHome}/processes/${qId}?activity=${selected.statementId}`}
					activity={selected}
					activities={activities}
					progressById={progressById}
					scheduled={scheduled}
					canManage={canManage}
					onClose={() => selectActivity(null)}
					onToast={showToast}
					onArchiveRequest={(id) => {
						selectActivity(null);
						setArchiveActivityId(id);
					}}
				/>
			)}

			{canManage && (
				<>
					<AddActivityModal
						isOpen={modal === 'add'}
						orgId={orgId}
						qId={qId}
						initialType={addType}
						onClose={() => setModal(null)}
						onCreated={handleCreated}
					/>
					<ShareModal
						isOpen={modal === 'share'}
						qId={qId}
						questionTitle={question?.statement ?? ''}
						activities={activities}
						rollupState={data.rollup.state}
						hasJoin={data.hasJoin}
						onClose={() => setModal(null)}
						onShared={() => onboarding.markStep(ONBOARDING_SHARED)}
					/>
					<SendUpdateModal
						isOpen={modal === 'update'}
						qId={qId}
						totals={data.totals}
						lastNudgeAt={progressById[qId]?.lastNudgeAt}
						onClose={() => setModal(null)}
						onSent={(count) => {
							setModal(null);
							showToast(tWithParams('Sent to {{count}} people', { count }));
						}}
					/>
					{question && (
						<EditQuestionModal
							isOpen={modal === 'edit'}
							question={question}
							activity={activity}
							organizationId={orgId}
							onClose={() => setModal(null)}
							onSaved={() => {
								setModal(null);
								showToast(t('Saved'));
							}}
							onUnlinked={() => {
								setModal(null);
								navigate(`/orgs/${orgId}`);
							}}
						/>
					)}
					<EditScheduledActionModal
						isOpen={editAction !== null}
						action={editAction}
						activities={activities}
						onClose={() => setEditAction(null)}
						onSaved={() => {
							setEditAction(null);
							showToast(t('Saved'));
						}}
					/>
					<ConfirmDialog
						isOpen={modal === 'archiveQuestion'}
						title={t('Archive this question?')}
						text={t(
							'The question and all its activities will be hidden from participants and from this console.',
						)}
						confirmLabel={t('Archive question')}
						danger
						operation="QuestionDashboard.archiveQuestion"
						onConfirm={handleArchiveQuestion}
						onCancel={() => setModal(null)}
					/>
					<ConfirmDialog
						isOpen={archiveActivityId !== null}
						title={t('Archive this activity?')}
						text={t(
							'It will disappear from this dashboard and participants will no longer see it.',
						)}
						confirmLabel={t('Archive')}
						danger
						operation="QuestionDashboard.archiveActivity"
						onConfirm={handleArchiveActivity}
						onCancel={() => setArchiveActivityId(null)}
					/>
				</>
			)}

			{toast}
		</StudioPage>
	);
}
