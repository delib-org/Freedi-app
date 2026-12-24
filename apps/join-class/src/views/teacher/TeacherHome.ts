import m from 'mithril';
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
import { everyGame } from '@/lib/allGames';
import { homeGames } from '@/lib/teacherHomeLists';
import { watchLibrary, type TeacherLibrary } from '@/lib/teacherLibrary';
import { buildRemoved, removedPlayed } from '@/lib/removedItems';
import { AllGames } from './AllGames';
import { ConfirmDialog } from './ConfirmDialog';
import { resetDeleteState, withoutDeleted } from './DeleteControl';
import { renderArchiveAnnouncer, resetArchiveState, withArchivedHere } from './ArchiveControl';
import { renderArchiveSection, resetArchiveSection } from './ArchiveSection';
import { renderContinueBanner } from './ContinueBanner';
import { renderCover } from './gameCover';
import { renderClasses, renderGames } from './homeSections';
import { PLANNING_PATH } from './TeacherDoors';
import { TeacherHomeHeader } from './TeacherHomeHeader';
import { planFactsOf } from './planRowFacts';
import { countOfPlan, gamesOfPlan, refreshCounts, removedGamesByPlan } from './planGamesCache';
import { configureCreate, onPageEscape, resetCreate } from './HomeCreate';
import {
	closeLessonPicker,
	isPickerNaming,
	isPickerOpen,
	back as pickerBack,
	openLessonPicker,
	renderPicker,
	type PlanToStart,
} from './LessonPicker';
import { preferClass } from './classFormState';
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
/** `/t?start=<planId>&game=<gameId>` (the end of planning): open "עם איזו כיתה משחקים?" for it. */
let startPlan: PlanToStart | null = null;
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

/** "משחק עם כיתה": the picker at the top of the page; it drops the plan name form. */
function openAddLesson(plan?: PlanToStart): void {
	resetCreate();
	openLessonPicker(
		{
			rows: currentRows,
			countOf: (id) => countOfPlan(id),
			kindOf: (id) => planFactsOf('', gamesOfPlan(id))?.kind,
		},
		plan,
	);
}

/** Opens the picker the address asks for, once: Back or a reload must not open it again. */
function startFromAddress(): void {
	if (startFor === null && startPlan === null) return;
	const shown = withArchivedHere(library.plans, library.lessons);
	currentRows = buildPlanRows(shown.lessons, shown.plans);
	if (startFor !== null) preferClass(startFor === FILTER_NO_CLASS ? null : startFor);
	const plan = startPlan ?? undefined;
	startFor = null;
	startPlan = null;
	window.history.replaceState(window.history.state, '', '/t');
	if (currentRows.length > 0) openAddLesson(plan);
}

/**
 * The top of the page: what is asked here, and the gold "משחק עם כיתה". The button hides while the
 * picker is open (it has its own buttons) and when there is nothing planned to start from.
 */
function renderHead(canStart: boolean): m.Vnode {
	return m('header.page-head', [
		m('.page-head__words', [
			m('h1.teacher-home__title', t('teacher.home.heading')),
			m('p.page-head__sub', t(canStart ? 'teacher.home.sub' : 'teacher.home.how')),
		]),
		canStart && !isPickerOpen()
			? m(
					'button.btn.btn--gold.teacher-home__new-lesson',
					{ type: 'button', 'data-action': 'add-lesson', onclick: () => openAddLesson() },
					t('teacher.lesson.new'),
				)
			: null,
	]);
}

/** No game was planned yet: one line and a way to "תכנון משחק" (planning IA 7.2). */
function renderNoPlans(): m.Vnode {
	return m('section.first-game', [
		renderCover('needs', 'large'),
		m('.first-game__words', [
			m('p.first-game__lead', t('teacher.home.no_plans')),
			m(
				m.route.Link,
				{ class: 'btn btn--gold', href: `${PLANNING_PATH}?new=1`, 'data-action': 'go-planning' },
				t('classPlan.new'),
			),
		]),
	]);
}

function renderLists(rows: PlanRow[]): m.Children {
	if (!library.ready) {
		return m('.teacher-home__skeleton', { 'aria-busy': 'true', 'aria-label': t('plan.loading') });
	}
	const archive = renderArchiveSection(
		removedPlayed(buildRemoved(library.lessons, library.plans, removedGamesByPlan())),
		{ entries: library.lessons, withClasses: true },
	);
	// No plans yet: nothing to start from; the way on is the planning door.
	if (rows.length === 0) return [renderNoPlans(), renderClasses([]), archive];
	const shown = withArchivedHere(library.plans, library.lessons);
	const listed = everyGame(shown.lessons);
	const now = Date.now();
	const games = homeGames(listed, now);

	return [
		isPickerOpen() ? m('.teacher-home__create', renderPicker()) : null,
		games.banner ? renderContinueBanner(games.banner) : null,
		renderGames(games, now, listed.length),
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
		const startId = m.route.param('start');
		startPlan = startId ? { planId: startId, gameId: m.route.param('game') } : null;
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
			if (next.ready) startFromAddress();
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
			m(TeacherHomeHeader, { current: 'games' }),
			m('main.teacher-home__body', [
				library.ready && m.route.param('all') === '1'
					? m(AllGames, { lessons: shown.lessons, plans: library.plans })
					: [renderHead(!emptyState), renderLists(rows)],
				renderArchiveAnnouncer(),
			]),
			m(WizColFooter),
			m(ConfirmDialog),
		]);
	},
};
