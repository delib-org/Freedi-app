import { Suspense } from 'react';
import { Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { useTranslation } from '@freedi/shared-i18n/react';
import { useAuth } from '@/auth/AuthContext';
import OrgMemberGate from '@/org/OrgMemberGate';
import { OrgProvider } from '@/org/OrgContext';
import { useDocumentDirection } from '@/hooks/useDocumentDirection';
import { usePreloadLazyChunks } from '@/hooks/usePreloadLazyChunks';
import { ToastUndoHost } from '@/components/atomic/molecules/ToastUndo';
import AppErrorBoundary from '@/components/AppErrorBoundary';
import { lazyWithRetry } from '@/utils/lazyWithRetry';
import Login from '@/pages/Login';
import HomeRedirect from '@/pages/HomeRedirect';
import OrgPicker from '@/pages/OrgPicker/OrgPicker';
import Personal from '@/pages/Personal/Personal';
import Processes from '@/pages/Processes';
import LegacyQuestionRedirect from '@/pages/_process/LegacyQuestionRedirect';
import People from '@/pages/People/People';
import Invite from '@/pages/Invite/Invite';
import AdminOrgs from '@/pages/AdminOrgs/AdminOrgs';
import AdminOrgDetail from '@/pages/AdminOrgs/AdminOrgDetail';
import AdminAgora from '@/pages/AdminAgora/AdminAgora';
import AdminSchoolDetail from '@/pages/AdminAgora/AdminSchoolDetail';
import AdminTeacherDetail from '@/pages/AdminAgora/AdminTeacherDetail';
import AdminClassDetail from '@/pages/AdminAgora/AdminClassDetail';
import LegacyAgoraRedirect from '@/pages/AgoraHome/LegacyAgoraRedirect';
import AgoraHome, { AgoraMine } from '@/pages/AgoraHome/AgoraHome';
import AccessRequests from '@/pages/AccessRequests/AccessRequests';
import AccessRequestDetail from '@/pages/AccessRequests/AccessRequestDetail';
import EventDashboard from '@/pages/EventDashboard';

// Heavy per-process screens load on demand.
const Process = lazyWithRetry(() => import('@/pages/Process'), 'Process');
const Stage = lazyWithRetry(() => import('@/pages/Stage'), 'Stage');
const ActivityResults = lazyWithRetry(
	() => import('@/pages/ActivityResults/ActivityResults'),
	'ActivityResults',
);
const RunView = lazyWithRetry(() => import('@/pages/RunView/RunView'), 'RunView');
const PlanWithAI = lazyWithRetry(() => import('@/pages/PlanWithAI/PlanWithAI'), 'PlanWithAI');

export default function App() {
	const { user, loading } = useAuth();
	usePreloadLazyChunks(Boolean(user));
	const { t } = useTranslation();
	const location = useLocation();
	useDocumentDirection();

	if (loading) {
		return <div className="studio-loading">{t('Loading…')}</div>;
	}

	if (!user) {
		const isInvite = location.pathname === '/invite';

		// The URL (e.g. /invite?token=…) is untouched, so the flow resumes after sign-in.
		return (
			<Login
				message={isInvite ? t('Sign in to accept your invitation') : undefined}
				messageHint={isInvite ? t('Use the email address the invitation was sent to.') : undefined}
			/>
		);
	}

	const fallback = <div className="studio-loading">{t('Loading…')}</div>;

	return (
		<OrgProvider>
			<ToastUndoHost />
			<AppErrorBoundary>
				<Suspense fallback={fallback}>
					<Routes>
						<Route path="/" element={<HomeRedirect />} />
						<Route path="/orgs" element={<OrgPicker />} />
						<Route element={<OrgMemberGate />}>
							<Route path="/orgs/:orgId" element={<Processes />} />
							<Route path="/orgs/:orgId/people" element={<People />} />
							<Route path="/orgs/:orgId/plan/new" element={<PlanWithAI />} />
							<Route path="/orgs/:orgId/processes/:processId" element={<Process />} />
							<Route path="/orgs/:orgId/processes/:processId/stages/:stageId" element={<Stage />} />
							<Route
								path="/orgs/:orgId/processes/:processId/results/:aId"
								element={<ActivityResults />}
							/>
							<Route path="/orgs/:orgId/processes/:processId/plan" element={<PlanWithAI />} />
							<Route path="/orgs/:orgId/processes/:processId/run/:aId" element={<RunView />} />
							{/* Old bookmarks and the links other apps hold. */}
							<Route path="/orgs/:orgId/questions/:qId/*" element={<LegacyQuestionRedirect />} />
						</Route>
						<Route path="/personal" element={<Personal />} />
						<Route path="/events/:eventId" element={<EventDashboard />} />
						<Route path="/invite" element={<Invite />} />
						<Route path="/admin/orgs" element={<AdminOrgs />} />
						<Route path="/admin/orgs/:orgId" element={<AdminOrgDetail />} />
						<Route path="/admin/schools" element={<AdminAgora />} />
						<Route path="/admin/schools/requests" element={<AccessRequests />} />
						<Route path="/admin/schools/requests/:requestId" element={<AccessRequestDetail />} />
						<Route path="/admin/schools/:schoolId" element={<AdminSchoolDetail />} />
						<Route path="/admin/schools/teachers/:schoolId/:uid" element={<AdminTeacherDetail />} />
						<Route path="/admin/schools/classes/:classId" element={<AdminClassDetail />} />
						<Route path="/schools" element={<AgoraHome />} />
						<Route path="/schools/mine" element={<AgoraMine />} />
						<Route path="/schools/requests" element={<AccessRequests />} />
						<Route path="/schools/requests/:requestId" element={<AccessRequestDetail />} />
						<Route path="/schools/teachers/:schoolId/:uid" element={<AdminTeacherDetail />} />
						<Route path="/schools/classes/:classId" element={<AdminClassDetail />} />
						{/* Old bookmarks, the links in emails already sent, and the Agora app's menu. */}
						<Route path="/admin/agora/*" element={<LegacyAgoraRedirect />} />
						<Route path="/agora/*" element={<LegacyAgoraRedirect />} />
						<Route path="*" element={<Navigate to="/" replace />} />
					</Routes>
				</Suspense>
			</AppErrorBoundary>
		</OrgProvider>
	);
}
