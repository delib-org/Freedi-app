import { Navigate, useNavigate } from 'react-router-dom';
import { useTranslation } from '@freedi/shared-i18n/react';
import { Button, EmptyState } from '@/components/atomic/atoms';
import StudioPage from '../_shared/StudioPage';
import { useGrace } from '../_shared/useGrace';
import OpenInClass from '../AdminAgora/sections/OpenInClass';
import { Loading } from '../AdminAgora/sections/LoadState';
import { ownSchoolsLabel, useAgoraAccess } from './useAgoraAccess';
import CoordinatorOverview from './CoordinatorOverview';
import TeacherOverview from './TeacherOverview';

/**
 * `/schools` — "My schools" for a regional coordinator (their schools, teachers
 * and classes), "My classes" for a teacher. A person
 * who is both lands on the coordinator view and reaches their own classes at
 * `/schools/mine`.
 */
export default function AgoraHome() {
	const { t } = useTranslation();
	const access = useAgoraAccess();
	const navigate = useNavigate();
	const title = t(ownSchoolsLabel(access));
	const crumbs = [{ label: title }];

	if (access.loading) {
		return (
			<StudioPage breadcrumb={crumbs} title={title}>
				<Loading />
			</StudioPage>
		);
	}

	if (access.isSupervisor) {
		return (
			<StudioPage
				breadcrumb={crumbs}
				title={title}
				actions={
					access.isTeacher ? (
						<Button
							text={t('My classes')}
							variant="secondary"
							onClick={() => navigate('/schools/mine')}
						/>
					) : undefined
				}
			>
				<CoordinatorOverview schools={access.supervisedSchools} />
			</StudioPage>
		);
	}

	if (access.isTeacher) {
		return (
			<StudioPage breadcrumb={crumbs} title={title} actions={<OpenInClass />}>
				<TeacherOverview />
			</StudioPage>
		);
	}

	return (
		<StudioPage breadcrumb={crumbs} title={title}>
			<EmptyState icon="🏫" title={t('You are not attached to a school yet.')} compact />
		</StudioPage>
	);
}

/** `/schools/mine` — the teacher's own classes for someone who also coordinates. */
export function AgoraMine() {
	const { t } = useTranslation();
	const access = useAgoraAccess();
	const denied = useGrace(!access.loading && !access.isTeacher);
	const title = t('My classes');

	if (denied) return <Navigate to="/schools" replace />;

	return (
		<StudioPage
			breadcrumb={[{ label: t(ownSchoolsLabel(access)), to: '/schools' }, { label: title }]}
			title={title}
			actions={access.isTeacher ? <OpenInClass /> : undefined}
		>
			{access.loading ? <Loading /> : access.isTeacher && <TeacherOverview />}
		</StudioPage>
	);
}
