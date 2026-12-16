import m from 'mithril';
import '@/styles/teacher.scss';
import '@/styles/mulberry/index.scss';
import { getUserState } from '@/lib/user';
import { t } from '@/lib/i18n';
import { setFollowLessonLanguage } from '@/lib/store';
import { WizColFooter } from '@/components/WizColFooter';
import type { Unsubscribe } from '@/lib/firebase';
import { FILTER_NO_CLASS } from '@/lib/planTree';
import { watchLibrary, type TeacherLibrary } from '@/lib/teacherLibrary';
import { lessonsWithClass, listedLessons } from '@/lib/teacherHomeLists';
import type { ClassLessonEntry } from '@/lib/joinSubscriptions';
import { TeacherBackBar } from './TeacherBackBar';
import { renderLessonRow } from './LessonRow';
import { renderArchiveAnnouncer, resetArchiveState, withArchivedHere } from './ArchiveControl';

/**
 * One class's lessons, `/t/classes/:classId` (docs/ia/join-class-teacher-home.md 4, 7): every
 * lesson the teacher has with the class, newest first, from every lesson plan, each saying which
 * plan it came from. `__none` lists the lessons held with no class. Read from the
 * same library as the home, so nothing more is fetched.
 */

let classId = '';
let library: TeacherLibrary = { plans: [], lessons: [], ready: false };
let stop: Unsubscribe | null = null;

function titleOf(lessons: readonly ClassLessonEntry[]): string {
	if (classId === FILTER_NO_CLASS) return t('teacher.lesson.class_none');

	return lessons[0]?.link.className.trim() || t('teacher.home.classes');
}

/** "From: <plan>". */
function contextOf(entry: ClassLessonEntry): string {
	const plan = library.plans.find((p) => p.planId === entry.link.planId)?.title ?? entry.title;

	return t('teacher.class.from', { plan });
}

export const ClassLessons: m.Component = {
	oninit() {
		setFollowLessonLanguage(false);
		classId = decodeURIComponent(m.route.param('classId') ?? '');
		library = { plans: [], lessons: [], ready: false };
		resetArchiveState();
		const uid = getUserState().user?.uid;
		if (!uid) return;
		stop = watchLibrary(uid, (next) => {
			library = next;
			m.redraw();
		});
	},

	onremove() {
		stop?.();
		stop = null;
	},

	view() {
		const shown = withArchivedHere(library.plans, library.lessons);
		const lessons = lessonsWithClass(listedLessons(shown.lessons, shown.plans), classId);

		return m('.teacher-home.class-lessons', [
			m(TeacherBackBar, {}),
			m('main.teacher-home__body', [
				library.ready
					? m('h1.teacher-home__title', { dir: 'auto' }, titleOf(lessons))
					: m('.teacher-home__skeleton', { 'aria-busy': 'true', 'aria-label': t('plan.loading') }),
				// the page's one main action: a new lesson with this class, chosen already
				library.ready
					? m(
							'.teacher-home__toolbar',
							m(
								m.route.Link,
								{
									class: 'btn btn--primary teacher-home__new-lesson',
									href: `/t?for=${encodeURIComponent(classId)}`,
									'data-action': 'add-lesson',
								},
								t('teacher.lesson.new'),
							),
						)
					: null,
				library.ready && lessons.length === 0
					? m('p.teacher-home__empty', t('teacher.class.empty'))
					: null,
				library.ready && lessons.length > 0
					? m(
							'ul.teacher-home__list.lesson-list',
							lessons.map((l) => renderLessonRow(l, { context: contextOf(l), withoutClass: true })),
						)
					: null,
			]),
			renderArchiveAnnouncer(),
			m(WizColFooter),
		]);
	},
};
