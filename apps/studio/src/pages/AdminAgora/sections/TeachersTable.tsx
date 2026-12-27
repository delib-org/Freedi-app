import { Link } from 'react-router-dom';
import { useTranslation } from '@freedi/shared-i18n/react';
import type { SupervisorTeacherRow } from '@freedi/shared-types';
import { EmptyState } from '@/components/atomic/atoms';
import { ADMIN_SCHOOLS_BASE } from '../agoraBase';
import styles from '../AdminDetail.module.scss';

/** A school's teachers by name, and how many classes each one teaches. */
export default function TeachersTable({
	rows,
	schoolId,
	basePath = ADMIN_SCHOOLS_BASE,
}: {
	rows: Array<Pick<SupervisorTeacherRow, 'uid' | 'name' | 'classCount'>>;
	schoolId: string;
	/** Where teacher pages live: `/admin/schools` (default) or `/schools`. */
	basePath?: string;
}) {
	const { t, currentLanguage } = useTranslation();
	const sorted = [...rows].sort((a, b) => a.name.localeCompare(b.name, currentLanguage));

	if (sorted.length === 0) return <EmptyState title={t('No teachers yet')} compact />;

	return (
		<div className={styles.tableWrap}>
			<table className={styles.table}>
				<thead>
					<tr>
						<th scope="col">{t('Teacher')}</th>
						<th scope="col">{t('Classes')}</th>
					</tr>
				</thead>
				<tbody>
					{sorted.map((row) => (
						<tr key={row.uid}>
							<th scope="row">
								<Link to={`${basePath}/teachers/${schoolId}/${row.uid}`}>{row.name}</Link>
							</th>
							<td>{row.classCount}</td>
						</tr>
					))}
				</tbody>
			</table>
		</div>
	);
}
