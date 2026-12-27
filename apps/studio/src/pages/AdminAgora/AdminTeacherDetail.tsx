import { Navigate, useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from '@freedi/shared-i18n/react';
import { useAgoraSchool } from '@/db/agoraAdmin';
import { useSupervisorConsole } from '@/db/agoraSupervisor';
import StudioPage from '../_shared/StudioPage';
import RemoveAccess from '../AccessRequests/RemoveAccess';
import { refreshAccessCount } from '../AccessRequests/accessCount';
import { useAgoraAccess } from '../AgoraHome/useAgoraAccess';
import { useAccessActor } from '../AccessRequests/useAccessActor';
import { useAgoraDetailAccess } from './agoraBase';
import ClassesTable from './sections/ClassesTable';
import { LoadError, Loading } from './sections/LoadState';
import styles from './AdminDetail.module.scss';

/** `/admin/schools/teachers/:schoolId/:uid` — one teacher and the classes they teach (system admin, or a regional coordinator whose scope covers the teacher). */
export default function AdminTeacherDetail() {
	const { t } = useTranslation();
	const { schoolId = '', uid = '' } = useParams<{ schoolId: string; uid: string }>();
	const { base, inAdminTree, rootLabel, enabled, denied } = useAgoraDetailAccess();
	const navigate = useNavigate();
	const actor = useAccessActor();
	const { supervisedSchools } = useAgoraAccess(!inAdminTree);
	const ownSchoolName = supervisedSchools.find((row) => row.schoolId === schoolId)?.name;

	const { data: school } = useAgoraSchool(schoolId, inAdminTree && enabled);
	const { data, loading, error, refresh } = useSupervisorConsole(
		enabled && schoolId && uid ? { view: 'teacher', schoolId, teacherId: uid } : null,
	);
	if (denied) return <Navigate to="/" replace />;

	const crumbs = [
		{ label: rootLabel, to: inAdminTree ? base : `${base}?school=${schoolId}` },
		...(inAdminTree ? [{ label: school?.name ?? t('School'), to: `${base}/${schoolId}` }] : []),
		{ label: data?.teacher.name ?? t('Teacher') },
	];

	return (
		<StudioPage
			breadcrumb={crumbs}
			title={data?.teacher.name ?? t('Teacher')}
			actions={
				// A coordinator removes a teacher of their own school from here; admins do it on the school page.
				actor && data && !inAdminTree ? (
					<RemoveAccess
						actor={actor}
						target={{ uid, role: 'teacher', schoolId }}
						personName={data.teacher.name}
						schoolName={ownSchoolName ?? t('School')}
						onRemoved={() => {
							void refreshAccessCount();
							navigate(`${base}?school=${schoolId}`);
						}}
					/>
				) : undefined
			}
		>
			{(!enabled || loading) && <Loading />}
			{error && (
				<LoadError error={error} notFoundText={t('Teacher not found.')} onRetry={refresh} />
			)}
			{data && (
				<>
					<h2 className={styles.sectionTitle}>{t('Classes')}</h2>
					<ClassesTable rows={data.classes} basePath={base} />
				</>
			)}
		</StudioPage>
	);
}
