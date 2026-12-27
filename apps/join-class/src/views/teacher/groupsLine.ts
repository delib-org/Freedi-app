import { t } from '@/lib/i18n';

/** "בערך 10 קבוצות של 3": what a number of students means in a needs game. */
export function groupsLine(students: number, groupSize: number): string {
	const groups = Math.max(1, Math.floor(students / groupSize));

	return groups === 1
		? t('teacher.lesson.groups_one', { size: groupSize })
		: t('teacher.lesson.groups', { n: groups, size: groupSize });
}
