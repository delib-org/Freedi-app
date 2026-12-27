import { Link } from 'react-router-dom';
import { useTranslation } from '@freedi/shared-i18n/react';
import { EmptyState } from '@/components/atomic/atoms';
import styles from '../AdminDetail.module.scss';

/** What every class row has, whichever callable it came from. */
export interface ClassLike {
	classId: string;
	name: string;
	gradeLevel?: string;
	teacherIds?: string[];
}

export interface ClassesTableProps {
	rows: ClassLike[];
	/** uid → name; when given, a Teachers column says who teaches each class. */
	teacherNames?: Map<string, string>;
	/** Where class pages live: `/admin/schools` or `/schools`. Without it, names are plain text. */
	basePath?: string;
}

/** Classes by name. */
export default function ClassesTable({ rows, teacherNames, basePath }: ClassesTableProps) {
	const { t, currentLanguage } = useTranslation();
	const sorted = [...rows].sort((a, b) => a.name.localeCompare(b.name, currentLanguage));

	if (sorted.length === 0) return <EmptyState title={t('No classes yet')} compact />;

	const teachersOf = (row: ClassLike) =>
		(row.teacherIds ?? [])
			// A coordinator limited to some teachers gets no names for the others.
			.map((uid) => teacherNames?.get(uid))
			.filter((name) => name !== undefined)
			.join(', ');

	return (
		<div className={styles.tableWrap}>
			<table className={styles.table}>
				<thead>
					<tr>
						<th scope="col">{t('Class')}</th>
						<th scope="col">{t('Grade level')}</th>
						{teacherNames && <th scope="col">{t('Teachers')}</th>}
					</tr>
				</thead>
				<tbody>
					{sorted.map((row) => (
						<tr key={row.classId}>
							<th scope="row">
								{basePath ? (
									<Link to={`${basePath}/classes/${row.classId}`}>{row.name}</Link>
								) : (
									row.name
								)}
							</th>
							<td>{row.gradeLevel || '—'}</td>
							{teacherNames && <td>{teachersOf(row) || '—'}</td>}
						</tr>
					))}
				</tbody>
			</table>
		</div>
	);
}
