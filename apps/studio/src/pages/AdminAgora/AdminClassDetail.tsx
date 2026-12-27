import { Navigate, useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from '@freedi/shared-i18n/react';
import { useAuth } from '@/auth/AuthContext';
import { useSupervisorConsole } from '@/db/agoraSupervisor';
import StudioPage from '../_shared/StudioPage';
import { useAgoraDetailAccess } from './agoraBase';
import ClassActions from './sections/ClassActions';
import OpenInClass from './sections/OpenInClass';
import TeachThisClass from './sections/TeachThisClass';
import { LoadError, Loading } from './sections/LoadState';
import styles from './AdminDetail.module.scss';

/** `/admin/schools/classes/:classId` — one class and who teaches it (system admin, coordinator in scope, or a teacher of the class). */
export default function AdminClassDetail() {
	const { t } = useTranslation();
	const navigate = useNavigate();
	const { classId = '' } = useParams<{ classId: string }>();
	const { base, inAdminTree, rootLabel, enabled, denied } = useAgoraDetailAccess();

	const { data, loading, error, refresh } = useSupervisorConsole(
		enabled && classId ? { view: 'class', classId } : null,
	);
	const { user } = useAuth();
	const teaches = !!data && data.teachers.some((teacher) => teacher.uid === user?.uid);

	if (denied) return <Navigate to="/" replace />;

	const title = data ? `${data.name}${data.gradeLevel ? ` · ${data.gradeLevel}` : ''}` : t('Class');
	const crumbs = [
		{ label: rootLabel, to: inAdminTree || !data ? base : `${base}?school=${data.schoolId}` },
		...(data && inAdminTree ? [{ label: data.schoolName, to: `${base}/${data.schoolId}` }] : []),
		{ label: title },
	];

	return (
		<StudioPage
			breadcrumb={crumbs}
			title={title}
			actions={
				data && inAdminTree ? (
					<ClassActions
						classId={data.classId}
						name={data.name}
						gradeLevel={data.gradeLevel}
						onChanged={refresh}
						onArchived={() => navigate(`${base}/${data.schoolId}`)}
					/>
				) : undefined
			}
		>
			{(!enabled || loading) && <Loading />}
			{error && <LoadError error={error} notFoundText={t('Class not found.')} onRetry={refresh} />}
			{data && (
				<>
					<p className={styles.meta}>
						{data.teachers.length > 0
							? `${t('Teachers')}: ${data.teachers.map((teacher) => teacher.name).join(', ')}`
							: t('No teachers yet')}
					</p>
					{inAdminTree && (
						<TeachThisClass
							classId={data.classId}
							teacherIds={data.teachers.map((teacher) => teacher.uid)}
							onChanged={refresh}
						/>
					)}
					{!inAdminTree && teaches && <OpenInClass />}
				</>
			)}
		</StudioPage>
	);
}
