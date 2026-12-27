import { useMemo } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useTranslation } from '@freedi/shared-i18n/react';
import type { TeacherConsoleDashboard } from '@freedi/shared-types';
import { useSupervisorConsole } from '@/db/agoraSupervisor';
import { SegmentedControl, Tag } from '@/components/atomic/atoms';
import ClassesTable from '../AdminAgora/sections/ClassesTable';
import TeachersTable from '../AdminAgora/sections/TeachersTable';
import { LoadError, Loading } from '../AdminAgora/sections/LoadState';
import { PERSONAL_SCHOOLS_BASE } from '../AdminAgora/agoraBase';
import SignUpLink from '../AccessRequests/SignUpLink';
import { useAccessCount } from '../AccessRequests/accessCount';
import accessStyles from '../AccessRequests/AccessRequests.module.scss';
import { pickSchoolId, readLastSchool, rememberSchool } from './lastSchool';
import styles from '../AdminAgora/AdminDetail.module.scss';

/**
 * A regional coordinator's overview: one school at a time (a filter, not a
 * level), its teachers and its classes. Read through the supervisor callable,
 * which applies the coordinator's scope.
 */
export default function CoordinatorOverview({
	schools,
}: {
	schools: TeacherConsoleDashboard['supervisedSchools'];
}) {
	const { t, tWithParams } = useTranslation();
	const waiting = useAccessCount(true);
	const [params, setParams] = useSearchParams();
	const schoolId = pickSchoolId(schools, params.get('school'), readLastSchool());
	const { data, loading, error, refresh } = useSupervisorConsole(
		schoolId ? { view: 'overview', schoolId } : null,
	);
	const school = data?.school ?? null;
	const teacherNames = useMemo(
		() => new Map((school?.teachers ?? []).map((row) => [row.uid, row.name])),
		[school],
	);

	const chooseSchool = (id: string) => {
		rememberSchool(id);
		setParams({ school: id });
	};

	return (
		<>
			{schools.length > 1 && schoolId && (
				<SegmentedControl
					ariaLabel={t('School')}
					segments={schools.map((row) => ({ id: row.schoolId, label: row.name }))}
					activeId={schoolId}
					onChange={chooseSchool}
				/>
			)}
			<div className={accessStyles.countLine}>
				<Link to={`${PERSONAL_SCHOOLS_BASE}/requests`}>{t('Access requests')}</Link>
				{waiting > 0 && (
					<Tag status="frozen" dot>
						{tWithParams('{{count}} waiting for approval', { count: waiting })}
					</Tag>
				)}
			</div>
			{loading && <Loading />}
			{error && <LoadError error={error} onRetry={refresh} />}
			{school && (
				<>
					<h2 className={styles.sectionTitle}>{school.name}</h2>

					<h2 className={styles.sectionTitle}>{t('Teachers')}</h2>
					<TeachersTable
						rows={school.teachers}
						schoolId={school.schoolId}
						basePath={PERSONAL_SCHOOLS_BASE}
					/>

					<h2 className={styles.sectionTitle}>{t('Classes')}</h2>
					<ClassesTable
						rows={school.classes}
						teacherNames={teacherNames}
						basePath={PERSONAL_SCHOOLS_BASE}
					/>

					<SignUpLink schoolId={school.schoolId} />
				</>
			)}
		</>
	);
}
