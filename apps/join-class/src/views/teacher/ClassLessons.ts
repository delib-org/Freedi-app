import m from 'mithril';
import { ConfirmDialog } from './ConfirmDialog';
import { resetDeleteState, withoutDeleted } from './DeleteControl';
import { resetLessonActions } from './LessonActions';
import '@/styles/teacher.scss';
import '@/styles/mulberry/index.scss';
import { getUserState } from '@/lib/user';
import { t } from '@/lib/i18n';
import { setFollowLessonLanguage } from '@/lib/store';
import { WizColFooter } from '@/components/WizColFooter';
import type { Unsubscribe } from '@/lib/firebase';
import { FILTER_NO_CLASS, buildPlanRows } from '@/lib/planTree';
import { watchLibrary, type TeacherLibrary } from '@/lib/teacherLibrary';
import { everyGame } from '@/lib/allGames';
import { classScreenOf, lessonsWithClass, type KnownClasses } from '@/lib/teacherHomeLists';
import { activeClassesOf } from '@/lib/teacherClasses';
import { TeacherBackBar } from './TeacherBackBar';
import { renderLessonRow } from './LessonRow';
import { refreshCounts } from './planGamesCache';
import { renderPlanOf } from './planLink';
import { renderArchiveAnnouncer, resetArchiveState, withArchivedHere } from './ArchiveControl';
import {
	deskClasses,
	deskLoad,
	isRenamingClass,
	openClassDesk,
	renderClassArchivedStrip,
	renderClassRename,
	renderClassTools,
} from './ClassDesk';

/**
 * One class's lessons, `/t/classes/:classId` (docs/ia/join-class-teacher-home.md 4, 7): every
 * lesson the teacher has with the class, newest first, from every lesson plan, each saying which
 * plan it came from. `__none` lists the lessons held with no class. Read from the
 * same library as the home, so nothing more is fetched.
 */

let classId = '';
let library: TeacherLibrary = { plans: [], lessons: [], ready: false };
let stop: Unsubscribe | null = null;

/** The class desk reads the classes; this is what the page's rules know of them. */
function knownClasses(): KnownClasses {
	const state = deskLoad();
	if (state === 'error') return 'error';
	if (state !== 'ready') return 'loading';

	return activeClassesOf(deskClasses());
}

function titleOf(name: string): string {
	if (classId === FILTER_NO_CLASS) return t('teacher.lesson.class_none');

	return name || t('teacher.home.classes');
}

export const ClassLessons: m.Component = {
	oninit() {
		setFollowLessonLanguage(false);
		classId = m.route.param('classId') ?? '';
		library = { plans: [], lessons: [], ready: false };
		resetArchiveState();
		resetLessonActions();
		resetDeleteState();
		const uid = getUserState().user?.uid;
		if (!uid) return;
		openClassDesk(uid);
		stop = watchLibrary(uid, (next) => {
			library = next;
			refreshCounts(buildPlanRows(next.lessons, next.plans));
			m.redraw();
		});
	},

	onremove() {
		stop?.();
		stop = null;
	},

	view() {
		const kept = withoutDeleted(library.plans, library.lessons);
		const shown = withArchivedHere(kept.plans, kept.lessons);
		const lessons = lessonsWithClass(everyGame(shown.lessons), classId);
		const classes = knownClasses();
		const mine = deskClasses().find((c) => c.classId === classId);
		const archived = mine?.archived === true;
		const screen = classScreenOf(classId, lessons, classes);
		const ready = library.ready && (classId === FILTER_NO_CLASS || classes !== 'loading');
		// an archived class keeps its name and its games; only starting a new game is off
		const name = archived ? mine.name : screen.name;

		return m('.teacher-home.class-lessons', [
			m(TeacherBackBar, {}),
			m('main.teacher-home__body', [
				ready
					? m('.plan-overview__head.class-desk__title-row', [
							mine && isRenamingClass(mine.classId)
								? renderClassRename(mine)
								: m('h1.teacher-home__title', { dir: 'auto' }, titleOf(name)),
							mine && !archived && !isRenamingClass(mine.classId) ? renderClassTools(mine) : null,
						])
					: m('.teacher-home__skeleton', { 'aria-busy': 'true', 'aria-label': t('plan.loading') }),
				// the page's one main action: a new lesson with this class, chosen already
				ready && mine && archived ? renderClassArchivedStrip(mine) : null,
				ready && screen.canStart && !archived
					? m(
							'.teacher-home__toolbar',
							m(
								m.route.Link,
								{
									class: 'btn btn--gold teacher-home__new-lesson',
									href: `/t?for=${encodeURIComponent(classId)}`,
									'data-action': 'add-lesson',
								},
								t('teacher.lesson.new'),
							),
						)
					: null,
				ready && screen.notFound && !archived
					? m(
							'p.teacher-home__empty',
							{ 'data-testid': 'class-not-found' },
							t('teacher.class.not_found'),
						)
					: null,
				ready && (!screen.notFound || archived) && lessons.length === 0
					? m('p.teacher-home__empty', t('teacher.class.empty'))
					: null,
				ready && lessons.length > 0
					? m(
							'ul.teacher-home__list.lesson-list',
							lessons.map((l) =>
								renderLessonRow(l, { context: renderPlanOf(l, library.plans), withoutClass: true }),
							),
						)
					: null,
			]),
			renderArchiveAnnouncer(),
			m(ConfirmDialog),
			m(WizColFooter),
		]);
	},
};
