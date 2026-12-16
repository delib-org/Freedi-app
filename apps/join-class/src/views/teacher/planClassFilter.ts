import m from 'mithril';
import { t } from '@/lib/i18n';
import type { ClassLessonEntry } from '@/lib/joinSubscriptions';
import { FILTER_ALL, FILTER_NO_CLASS, classesOf, showsClassFilter } from '@/lib/planTree';

/**
 * The plan screen's class filter (docs/ia/join-class-teacher-home.md 8): one row of choice pills,
 * "All classes" first, shown when the plan's lessons were held with two or more classes. The
 * chosen pill is solid and pressed (`aria-pressed`); each is a plain button in the tab order.
 */
/**
 * The filter in force: "all" once the filter row is not shown (fewer than two classes left) or
 * the chosen class has no lessons any more, so no lesson stays hidden behind a filter she
 * cannot see.
 */
export function effectiveClassFilter(lessons: readonly ClassLessonEntry[], chosen: string): string {
	if (chosen === FILTER_ALL || !showsClassFilter(lessons)) return FILTER_ALL;

	return classesOf(lessons).some((c) => c.id === chosen) ? chosen : FILTER_ALL;
}

export function renderClassFilter(
	lessons: readonly ClassLessonEntry[],
	chosen: string,
	onChoose: (classId: string) => void,
): m.Children {
	if (!showsClassFilter(lessons)) return null;
	const choices = [
		{ id: FILTER_ALL, name: t('classPlan.filter_all') },
		...classesOf(lessons).map((c) => ({
			id: c.id,
			name: c.id === FILTER_NO_CLASS ? t('teacher.lesson.class_none') : c.name,
		})),
	];

	return m(
		'.plan-overview__filter',
		{ role: 'group', 'aria-label': t('teacher.home.classes') },
		choices.map((choice) =>
			m(
				'button.plan-overview__filter-choice',
				{
					key: choice.id || 'all',
					type: 'button',
					'aria-pressed': choice.id === chosen ? 'true' : 'false',
					'data-class-filter': choice.id || 'all',
					onclick: () => onChoose(choice.id),
				},
				m('bdi', { dir: 'auto' }, choice.name),
			),
		),
	);
}
