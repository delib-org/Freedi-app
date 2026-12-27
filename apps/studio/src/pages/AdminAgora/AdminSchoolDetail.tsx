import { useMemo, useState } from 'react';
import { Link, Navigate, useParams, useSearchParams } from 'react-router-dom';
import type { AgoraClass } from '@freedi/shared-types';
import { useTranslation } from '@freedi/shared-i18n/react';
import { useOrg } from '@/org/OrgContext';
import { useAgoraClasses, useAgoraSchool } from '@/db/agoraAdmin';
import { openAgoraClass } from '@/db/agoraAdminFunctions';
import { useSupervisorConsole } from '@/db/agoraSupervisor';
import { logError } from '@/utils/logError';
import { Button, EmptyState, Input, Skeleton } from '@/components/atomic/atoms';
import StudioPage from '../_shared/StudioPage';
import { useGrace } from '../_shared/useGrace';
import OpenClassModal from './OpenClassModal';
import SchoolSupervisors, { type TeacherOption } from './SchoolSupervisors';
import TeachThisClass from './sections/TeachThisClass';
import SchoolTeachers from './sections/SchoolTeachers';
import WaitingRequests from './sections/WaitingRequests';
import ClassActions from './sections/ClassActions';
import ArchivedClasses from './sections/ArchivedClasses';
import { LoadError } from './sections/LoadState';
import SignUpLink from '../AccessRequests/SignUpLink';
import styles from './AdminAgora.module.scss';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** One class row's inline teacher-assignment form. */
function AssignTeacher({ agoraClass }: { agoraClass: AgoraClass }) {
	const { t } = useTranslation();
	const [email, setEmail] = useState('');
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState('');

	const canSubmit = EMAIL_PATTERN.test(email.trim().toLowerCase()) && !busy;

	const assign = async () => {
		if (!canSubmit) return;
		setBusy(true);
		setError('');
		try {
			await openAgoraClass({
				action: 'assignTeacher',
				classId: agoraClass.classId,
				teacherEmail: email.trim().toLowerCase(),
			});
			setEmail('');
		} catch (err) {
			logError(err, { operation: 'AdminSchoolDetail.assignTeacher' });
			setError(
				t('Could not assign — the teacher must sign in to WizCol Class with Google once first.'),
			);
		} finally {
			setBusy(false);
		}
	};

	return (
		<div className={styles.assign}>
			<Input
				type="email"
				ariaLabel={t('Teacher email')}
				placeholder={t('Teacher email')}
				value={email}
				onChange={setEmail}
			/>
			<Button
				text={busy ? t('Assigning…') : t('Assign teacher')}
				variant="secondary"
				disabled={!canSubmit}
				onClick={() => void assign()}
			/>
			{error && <p className={styles.error}>{error}</p>}
		</div>
	);
}

/** `/admin/schools/:schoolId` — one school's teachers, supervisors and classes (system admins only). */
export default function AdminSchoolDetail() {
	const { t } = useTranslation();
	const { schoolId } = useParams<{ schoolId: string }>();
	const { isSystemAdmin, loading: orgLoading } = useOrg();
	const [params, setParams] = useSearchParams();
	const showModal = params.get('new') === '1';
	const denied = useGrace(!orgLoading && !isSystemAdmin);

	const { data: school, loading: schoolLoading } = useAgoraSchool(schoolId, isSystemAdmin);
	const { data: classes, loading, error } = useAgoraClasses(schoolId, isSystemAdmin);
	const overview = useSupervisorConsole(
		isSystemAdmin && schoolId ? { view: 'overview', schoolId } : null,
	);
	// Supervisor display names live on the system view (shared with /admin/schools's cache).
	const system = useSupervisorConsole(isSystemAdmin ? { view: 'system', days: 30 } : null);

	const overviewSchool = overview.data?.school ?? null;
	const teacherNames = useMemo(
		() => new Map((overviewSchool?.teachers ?? []).map((row) => [row.uid, row.name])),
		[overviewSchool],
	);
	const supervisorNames = useMemo(
		() =>
			new Map(
				(system.data?.schools ?? [])
					.find((row) => row.schoolId === schoolId)
					?.supervisors.map((row) => [row.uid, row.name]) ?? [],
			),
		[system.data, schoolId],
	);
	// Everyone a supervisor could be narrowed to: the school's own teachers plus every class's.
	const teacherOptions = useMemo<TeacherOption[]>(() => {
		const uids = new Set<string>([
			...(school?.teacherIds ?? []),
			...classes.flatMap((agoraClass) => agoraClass.teacherIds),
			...teacherNames.keys(),
		]);

		return [...uids]
			.map((uid) => ({ uid, name: teacherNames.get(uid) ?? t('Teacher') }))
			.sort((a, b) => a.name.localeCompare(b.name));
	}, [school, classes, teacherNames, t]);

	if (denied) return <Navigate to="/" replace />;

	if (!isSystemAdmin || schoolLoading) {
		return (
			<StudioPage breadcrumb={[{ label: t('Schools'), to: '/admin/schools' }]}>
				<div className="studio-loading">{t('Loading…')}</div>
			</StudioPage>
		);
	}

	if (!school) {
		return (
			<StudioPage breadcrumb={[{ label: t('Schools'), to: '/admin/schools' }]}>
				<EmptyState variant="error" title={t('School not found.')} compact />
			</StudioPage>
		);
	}

	const openModal = () => setParams({ new: '1' });
	const closeModal = () => setParams({});
	const refreshConsole = () => {
		overview.refresh();
		system.refresh();
	};
	const activeClasses = classes
		.filter((agoraClass) => agoraClass.status === 'active')
		.sort((a, b) => a.name.localeCompare(b.name));
	const archivedClasses = classes
		.filter((agoraClass) => agoraClass.status === 'archived')
		.sort((a, b) => a.name.localeCompare(b.name));

	return (
		<StudioPage
			breadcrumb={[{ label: t('Schools'), to: '/admin/schools' }, { label: school.name }]}
			title={school.name}
			actions={
				<>
					<Button text={t('Refresh')} variant="secondary" onClick={refreshConsole} />
					<Button text={`+ ${t('New class')}`} variant="primary" onClick={openModal} />
				</>
			}
		>
			{school.city && <p className={styles.meta}>{school.city}</p>}

			{/* The names of teachers and coordinators come from this call; without it they read "Teacher". */}
			{overview.error && <LoadError error={overview.error} onRetry={overview.refresh} />}

			<WaitingRequests schoolId={school.schoolId} onApproved={refreshConsole} />
			<SchoolTeachers school={school} names={teacherNames} onChanged={refreshConsole} />
			<SignUpLink schoolId={school.schoolId} />
			<SchoolSupervisors
				school={school}
				teachers={teacherOptions}
				supervisorNames={supervisorNames}
				onChanged={refreshConsole}
			/>

			<section aria-label={t('Classes')}>
				<h2 className={styles.sectionTitle}>{t('Classes')}</h2>

				{loading && (
					<div className={styles.skeleton} aria-hidden="true">
						<Skeleton variant="header" />
						<Skeleton variant="text" />
						<Skeleton variant="text" />
					</div>
				)}

				{error && <EmptyState variant="error" title={t('Could not load the classes.')} compact />}

				{!loading && !error && activeClasses.length === 0 && (
					<EmptyState
						icon="🎓"
						title={t('No classes yet')}
						action={<Button text={`+ ${t('New class')}`} variant="primary" onClick={openModal} />}
					/>
				)}

				{activeClasses.length > 0 && (
					<ul className={styles.classList}>
						{activeClasses.map((agoraClass) => {
							return (
								<li key={agoraClass.classId} className={styles.classCard}>
									<div className={styles.classHead}>
										<h3 className={styles.className}>
											<Link to={`/admin/schools/classes/${agoraClass.classId}`}>
												{agoraClass.name}
												{agoraClass.gradeLevel ? ` · ${agoraClass.gradeLevel}` : ''}
											</Link>
										</h3>
										<code className={styles.classCode}>{agoraClass.classCode}</code>
										<ClassActions
											classId={agoraClass.classId}
											name={agoraClass.name}
											gradeLevel={agoraClass.gradeLevel}
											onChanged={refreshConsole}
										/>
									</div>
									<p className={styles.meta}>
										{agoraClass.teacherIds.length > 0
											? `${t('Teachers')}: ${agoraClass.teacherIds.map((uid) => teacherNames.get(uid) ?? t('Teacher')).join(', ')}`
											: t('No teachers yet')}
									</p>
									<TeachThisClass
										classId={agoraClass.classId}
										teacherIds={agoraClass.teacherIds}
										onChanged={refreshConsole}
									/>
									<AssignTeacher agoraClass={agoraClass} />
								</li>
							);
						})}
					</ul>
				)}
				<ArchivedClasses classes={archivedClasses} onChanged={refreshConsole} />
			</section>

			{showModal && schoolId && <OpenClassModal schoolId={schoolId} onClose={closeModal} />}
		</StudioPage>
	);
}
