import m from 'mithril';
import { resetLessonActions } from './LessonActions';
import '@/styles/teacher.scss';
import '@/styles/mulberry/index.scss';
import { getUserState } from '@/lib/user';
import { claimInvitations } from '@/lib/teacherAccess';
import { t } from '@/lib/i18n';
import { setFollowLessonLanguage } from '@/lib/store';
import { WizColFooter } from '@/components/WizColFooter';
import type { Unsubscribe } from '@/lib/firebase';
import { startPathOf } from '@/lib/lessonLinks';
import { buildPlanRows, type PlanRow } from '@/lib/planTree';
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
import { resetCoverState } from './CoverControl';
import { renderCover } from './gameCover';
import { PlanLibrary, openLibrary } from './PlanLibrary';
import { renderClasses, renderGames, renderStartPlans } from './homeSections';
import { PLANNING_PATH } from './TeacherDoors';
import { TeacherHomeHeader } from './TeacherHomeHeader';
import { invalidateGames, refreshCounts, removedGamesByPlan } from './planGamesCache';
import { openClassDesk } from './ClassDesk';

let library: TeacherLibrary = { plans: [], lessons: [], ready: false };
let unsub: Unsubscribe | null = null;
/** The class she came from (`/t?for=<classId>`, "מתחילים משחק" on a class page): it goes on to the start page. */
let forClass: string | undefined;

/** An address of before the start page existed (`/t?start=<planId>&game=<gameId>`) goes on to it. */
function leftForStart(): boolean {
	const planId = m.route.param('start');
	if (!planId) return false;
	const gameId = m.route.param('game');
	m.route.set(startPathOf(planId, { gameId }), undefined, { replace: true });

	return true;
}

/** The top of the page: what is asked here, and how a game starts. */
function renderHead(): m.Vnode {
	return m('header.page-head', [
		m('.page-head__words', [
			m('h1.teacher-home__title', t('teacher.home.heading')),
			m('p.page-head__sub', t('teacher.home.sub')),
		]),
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
	const shown = withArchivedHere(library.plans, library.lessons);
	const listed = everyGame(shown.lessons);
	const now = Date.now();
	const games = homeGames(listed, now);
	// an old game that no plan stands behind has nothing to start from
	const plans = rows.filter((row) => row.doc !== null);
	const own = plans.length > 0 ? renderStartPlans(plans, forClass) : renderNoPlans();
	const shared = m(PlanLibrary, { lessons: shown.lessons, onHome: true, classId: forClass });

	return [
		games.banner ? renderContinueBanner(games.banner) : null,
		// With no plan of her own the ready ones come first: she can play right away.
		...(plans.length > 0 ? [own, shared] : [shared, own]),
		renderGames(games, now, listed.length),
		renderClasses(listed),
		archive,
	];
}

export const TeacherHome: m.Component = {
	oninit() {
		// The teacher's own screens keep the teacher's language, whatever the lesson's is.
		setFollowLessonLanguage(false);
		library = { plans: [], lessons: [], ready: false };
		if (leftForStart()) return;
		forClass = m.route.param('for') || undefined;
		resetCoverState();
		// an edit does not move the plan's stamp, and the cards say whether a plan is ready
		invalidateGames();
		resetArchiveState();
		resetLessonActions();
		resetDeleteState();
		resetArchiveSection();
		const uid = getUserState().user?.uid;
		if (!uid) return;
		void claimInvitations(uid);
		openClassDesk(uid);
		openLibrary();
		if (unsub) unsub();
		unsub = watchLibrary(uid, (next) => {
			library = next;
			refreshCounts(buildPlanRows(next.lessons, next.plans));
			m.redraw();
		});
	},

	onremove() {
		if (unsub) {
			unsub();
			unsub = null;
		}
	},

	view() {
		const kept = withoutDeleted(library.plans, library.lessons);
		const shown = withArchivedHere(kept.plans, kept.lessons);
		const rows = library.ready ? buildPlanRows(shown.lessons, shown.plans) : [];

		return m('.teacher-home', [
			m(TeacherHomeHeader, { current: 'games' }),
			m('main.teacher-home__body', [
				library.ready && m.route.param('all') === '1'
					? m(AllGames, { lessons: shown.lessons, plans: library.plans })
					: [renderHead(), renderLists(rows)],
				renderArchiveAnnouncer(),
			]),
			m(WizColFooter),
			m(ConfirmDialog),
		]);
	},
};
