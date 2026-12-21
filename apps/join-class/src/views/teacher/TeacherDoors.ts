import m from 'mithril';
import { t } from '@/lib/i18n';
import { TEACHER_HOME_PATH } from './TeacherBackBar';

/**
 * The two doors of the teacher's place (planning IA 4, 5): "משחקים" (what is being played and
 * what was) and "תכנון משחק" (what she prepares). Equal in rank, on `/t` and `/t/plans`, with the
 * current one marked in words for a screen reader as well as by its look.
 */

export const PLANNING_PATH = '/t/plans';

export type DoorId = 'games' | 'planning';

export interface TeacherDoorsAttrs {
	current: DoorId;
}

export const TeacherDoors: m.Component<TeacherDoorsAttrs> = {
	view({ attrs }) {
		const door = (id: DoorId, href: string, label: string): m.Vnode =>
			m(
				'li.teacher-doors__item',
				{ key: id },
				m(
					m.route.Link,
					{
						class: `teacher-doors__link${attrs.current === id ? ' teacher-doors__link--current' : ''}`,
						href,
						'data-door': id,
						'aria-current': attrs.current === id ? 'page' : undefined,
					},
					label,
				),
			);

		return m(
			'nav.teacher-doors',
			{ 'aria-label': t('teacher.nav.aria') },
			m('ul.teacher-doors__list', [
				door('games', TEACHER_HOME_PATH, t('teacher.home.title')),
				door('planning', PLANNING_PATH, t('teacher.nav.planning')),
			]),
		);
	},
};
