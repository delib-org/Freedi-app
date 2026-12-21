import m from 'mithril';
import { iconLabel } from './ConsoleIcon';
import { resetLessonActions } from './LessonActions';
import '@/styles/teacher.scss';
import '@/styles/mulberry/index.scss';
import { getRandomUID } from '@freedi/shared-types';
import { getUserState } from '@/lib/user';
import { claimInvitations } from '@/lib/teacherAccess';
import { getLang, t } from '@/lib/i18n';
import { setFollowLessonLanguage } from '@/lib/store';
import { WizColFooter } from '@/components/WizColFooter';
import type { Unsubscribe } from '@/lib/firebase';
import { ensurePlan, writeGame } from '@/lib/classPlans';
import { emptySnapshot } from '@/lib/classroom/gameSnapshotEdit';
import { gamePathOf } from '@/lib/lessonLinks';
import { buildPlanRows, FILTER_NO_CLASS, type PlanRow } from '@/lib/planTree';
import { currentLessons, listedLessons } from '@/lib/teacherHomeLists';
import { watchLibrary, type TeacherLibrary } from '@/lib/teacherLibrary';
import { buildRemoved } from '@/lib/removedItems';
import { ConfirmDialog } from './ConfirmDialog';
import { resetDeleteState, withoutDeleted } from './DeleteControl';
import { renderArchiveAnnouncer, resetArchiveState, withArchivedHere } from './ArchiveControl';
import { renderArchiveSection, resetArchiveSection } from './ArchiveSection';
import { renderClasses, renderCurrent, renderRecent } from './homeSections';
import { PLANNING_PATH, TeacherDoors } from './TeacherDoors';
import { TeacherHomeHeader } from './TeacherHomeHeader';
import { countOfPlan, refreshCounts, removedGamesByPlan } from './planGamesCache';
import { configureCreate, onPageEscape, resetCreate } from './HomeCreate';
import {
	closeLessonPicker,
	isPickerNaming,
	isPickerOpen,
	back as pickerBack,
	openLessonPicker,
	renderPicker,
} from './LessonPicker';
import { preferClass } from './ClassForm';
import { openClassDesk } from './ClassDesk';

let library: TeacherLibrary = { plans: [], lessons: [], ready: false };
let unsub: Unsubscribe | null = null;
/** The rows the view last drew, for the picker's open (it opens from a click, outside the view). */
let currentRows: PlanRow[] = [];
/**
 * `/t?for=<classId>` ("+ שיעור עם כיתה" on a class screen): open the lesson picker, with that
 * class chosen, once the library is read. `__none` stands for "בלי כיתה".
 */
let startFor: string | null = null;
/** Ids of the plan and first game being made; kept until it succeeds so a retry reuses them. */
let pendingIds: { planId: string; gameId: string } | null = null;

/** "+ תוכנית משחק חדשה": the plan doc and a first game named after it, then the game's questions (flow 1). */
async function createPlan(title: string): Promise<string> {
	const uid = getUserState().user?.uid;
	if (!uid) throw new Error('not signed in');
	const ids = pendingIds ?? { planId: getRandomUID(), gameId: getRandomUID() };
	pendingIds = ids;
	await ensurePlan(ids.planId, title, uid);
	await writeGame({
		planId: ids.planId,
		gameId: ids.gameId,
		title,
		order: 0,
		snapshot: emptySnapshot(getLang()),
		ownerUid: uid,
	});
	pendingIds = null;

	return gamePathOf(ids.planId, ids.gameId);
}

/** "+ שיעור עם כיתה": the picker under the toolbar; it drops the plan name form. */
function openAddLesson(): void {
	resetCreate();
	openLessonPicker({ rows: currentRows, countOf: (id) => countOfPlan(id) });
}

/**
 * The way to start. It hides while the picker's form is open (the form has its own buttons).
 * "A game with a class" is the page's main action only when there is no current game: with
 * one, the solid button is "המשך למשחק" on its card. Planning a new game lives on its own door,
 * "תכנון משחק" (`/t/plans`).
 */
function renderToolbar(hasCurrent: boolean): m.Children {
	const formOpen = isPickerOpen();

	return [
		formOpen
			? null
			: m('.teacher-home__toolbar', [
					m(
						'button.btn.btn--icon.teacher-home__new-lesson',
						{
							type: 'button',
							class: hasCurrent ? 'btn--secondary teacher-home__new-lesson--quiet' : 'btn--primary',
							'data-action': 'add-lesson',
							onclick: () => openAddLesson(),
						},
						iconLabel('plus', t('teacher.lesson.new')),
					),
				]),
		isPickerOpen() ? m('.teacher-home__create', renderPicker()) : null,
	];
}

/** No game was planned yet: one line and a way to "תכנון משחק" (planning IA 7.2). */
function renderNoPlans(): m.Vnode {
	return m('section.teacher-home__no-plans', [
		m('p.teacher-home__empty', t('teacher.home.no_plans')),
		m(
			m.route.Link,
			{ class: 'btn btn--primary btn--icon', href: PLANNING_PATH, 'data-action': 'go-planning' },
			iconLabel('plus', t('teacher.nav.planning')),
		),
	]);
}

function renderLists(rows: PlanRow[]): m.Children {
	if (!library.ready) {
		return m('.teacher-home__skeleton', { 'aria-busy': 'true', 'aria-label': t('plan.loading') });
	}
	const archive = renderArchiveSection(
		buildRemoved(library.lessons, library.plans, removedGamesByPlan()),
		library.lessons,
	);
	// No plans yet: nothing to start from; the way on is the planning door.
	if (rows.length === 0) return [renderNoPlans(), archive];
	const shown = withArchivedHere(library.plans, library.lessons);
	const listed = listedLessons(shown.lessons, shown.plans);
	const now = Date.now();

	return [
		renderCurrent(listed, now),
		renderToolbar(currentLessons(listed, now).length > 0),
		renderRecent(listed, now),
		renderClasses(listed),
		archive,
	];
}

/** Escape: the picker's list or class form steps back; the name forms step back themselves. */
function onEscape(e: KeyboardEvent): void {
	if (e.key === 'Escape' && isPickerOpen() && !isPickerNaming()) {
		e.preventDefault();
		pickerBack();

		return;
	}
	onPageEscape(e);
}

export const TeacherHome: m.Component = {
	oninit() {
		// The teacher's own screens keep the teacher's language, whatever the lesson's is.
		setFollowLessonLanguage(false);
		library = { plans: [], lessons: [], ready: false };
		closeLessonPicker();
		resetCreate();
		configureCreate({
			mode: 'plan',
			sourceCount: () => 0,
			blankAllowed: () => true,
			createNew: createPlan,
			createCopy: () => Promise.reject(new Error('a plan has no copy form')),
		});
		startFor = m.route.param('for') || null;
		resetArchiveState();
		resetLessonActions();
		resetDeleteState();
		resetArchiveSection();
		const uid = getUserState().user?.uid;
		if (!uid) return;
		void claimInvitations(uid);
		openClassDesk(uid);
		if (unsub) unsub();
		unsub = watchLibrary(uid, (next) => {
			library = next;
			refreshCounts(buildPlanRows(next.lessons, next.plans));
			if (startFor !== null && next.ready) {
				const shown = withArchivedHere(next.plans, next.lessons);
				currentRows = buildPlanRows(shown.lessons, shown.plans);
				preferClass(startFor === FILTER_NO_CLASS ? null : startFor);
				startFor = null;
				// used once: Back or a reload must not open the picker again
				window.history.replaceState(window.history.state, '', '/t');
				if (currentRows.length > 0) openAddLesson();
			}
			m.redraw();
		});
	},

	onremove() {
		closeLessonPicker();
		if (unsub) {
			unsub();
			unsub = null;
		}
	},

	view() {
		const kept = withoutDeleted(library.plans, library.lessons);
		const shown = withArchivedHere(kept.plans, kept.lessons);
		const rows = library.ready ? buildPlanRows(shown.lessons, shown.plans) : [];
		currentRows = rows;
		const emptyState = library.ready && rows.length === 0;

		return m('.teacher-home', { onkeydown: (e: KeyboardEvent) => onEscape(e) }, [
			m(TeacherHomeHeader),
			m('main.teacher-home__body', [
				m(TeacherDoors, { current: 'games' }),
				m('h1.teacher-home__title', t('teacher.home.title')),
				emptyState ? m('p.teacher-home__how', t('teacher.home.how')) : null,
				renderLists(rows),
				renderArchiveAnnouncer(),
			]),
			m(WizColFooter),
			m(ConfirmDialog),
		]);
	},
};
