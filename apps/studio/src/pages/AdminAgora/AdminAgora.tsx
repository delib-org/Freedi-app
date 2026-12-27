import { Link, Navigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from '@freedi/shared-i18n/react';
import { useOrg } from '@/org/OrgContext';
import { useAgoraSchools } from '@/db/agoraAdmin';
import { Button, EmptyState, Skeleton, Tag } from '@/components/atomic/atoms';
import StudioPage from '../_shared/StudioPage';
import { useGrace } from '../_shared/useGrace';
import { useAccessCount } from '../AccessRequests/accessCount';
import OpenSchoolModal from './OpenSchoolModal';
import accessStyles from '../AccessRequests/AccessRequests.module.scss';
import styles from './AdminAgora.module.scss';

/** `/admin/schools` — every school (system admins only). */
export default function AdminAgora() {
	const { t, tWithParams } = useTranslation();
	const { isSystemAdmin, loading: orgLoading } = useOrg();
	const [params, setParams] = useSearchParams();
	const showModal = params.get('new') === '1';
	const denied = useGrace(!orgLoading && !isSystemAdmin);
	const waiting = useAccessCount(isSystemAdmin);

	const { data: schools, loading, error } = useAgoraSchools(isSystemAdmin);

	if (denied) return <Navigate to="/" replace />;

	if (!isSystemAdmin) {
		return (
			<StudioPage breadcrumb={[{ label: t('Schools') }]}>
				<div className="studio-loading">{t('Loading…')}</div>
			</StudioPage>
		);
	}

	const openModal = () => setParams({ new: '1' });
	const closeModal = () => setParams({});
	const activeSchools = schools.filter((school) => school.status === 'active');

	return (
		<StudioPage
			breadcrumb={[{ label: t('Schools') }]}
			title={t('Schools')}
			actions={<Button text={`+ ${t('Open school')}`} variant="primary" onClick={openModal} />}
		>
			<div className={accessStyles.countLine}>
				<Link to="/admin/schools/requests">{t('Access requests')}</Link>
				{waiting > 0 && (
					<Tag status="frozen" dot>
						{tWithParams('{{count}} waiting for approval', { count: waiting })}
					</Tag>
				)}
			</div>

			<section aria-label={t('Schools')}>
				{loading && (
					<div className={styles.skeleton} aria-hidden="true">
						<Skeleton variant="header" />
						<Skeleton variant="text" />
						<Skeleton variant="text" />
					</div>
				)}

				{error && <EmptyState variant="error" title={t('Could not load the schools.')} compact />}

				{!loading && !error && activeSchools.length === 0 && (
					<EmptyState
						icon="🏫"
						title={t('No schools yet')}
						action={<Button text={`+ ${t('Open school')}`} variant="primary" onClick={openModal} />}
					/>
				)}

				{activeSchools.length > 0 && (
					<table className={styles.table}>
						<thead>
							<tr>
								<th scope="col">{t('School')}</th>
								<th scope="col">{t('Locality')}</th>
								<th scope="col">{t('Classes')}</th>
								<th scope="col">{t('Regional coordinators')}</th>
							</tr>
						</thead>
						<tbody>
							{activeSchools.map((school) => (
								<tr key={school.schoolId}>
									<th scope="row">
										<Link to={`/admin/schools/${school.schoolId}`}>{school.name}</Link>
									</th>
									<td>{school.city ?? '—'}</td>
									<td className="stat-number">{school.classCount}</td>
									<td>{school.supervisorIds?.length ?? 0}</td>
								</tr>
							))}
						</tbody>
					</table>
				)}
			</section>

			{showModal && <OpenSchoolModal onClose={closeModal} />}
		</StudioPage>
	);
}
