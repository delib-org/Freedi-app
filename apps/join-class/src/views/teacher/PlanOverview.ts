import m from 'mithril';
import '@/styles/teacher.scss';
import '@/styles/mulberry/index.scss';
import type { ClassGame, ClassPlan } from '@freedi/shared-types';
import { WizColFooter } from '@/components/WizColFooter';
import { activeGames, subscribeToGames } from '@/lib/classPlans';
import type { Unsubscribe } from '@/lib/firebase';
import { t } from '@/lib/i18n';
import type { ClassLessonEntry } from '@/lib/joinSubscriptions';
import { gamePathOf } from '@/lib/lessonLinks';
import { setFollowLessonLanguage } from '@/lib/store';
import { watchLibrary, type TeacherLibrary } from '@/lib/teacherLibrary';
import { getUserState } from '@/lib/user';
import { renderActivityCard, renderArchivedActivity } from './ActivityCard';
import {
	isRestoredHere,
	renderArchiveAnnouncer,
	renderArchivedStrip,
	resetArchiveState,
	wasArchivedHere,
} from './ArchiveControl';
import { ConfirmDialog } from './ConfirmDialog';
import { iconLabel } from './ConsoleIcon';
import { resetDeleteState, wasDeleted } from './DeleteControl';
import { closeMenu } from './foldedMenu';
import {
	configureCreate,
	createIdle,
	onPageEscape,
	picking,
	renderCreate,
	resetCreate,
	startCreate,
} from './HomeCreate';
import { NotYourLesson } from './NotYourLesson';
import {
	copySourcesShown,
	createBlankActivity,
	createCopiedActivity,
	loadCopySources,
	resetPlanCopy,
} from './planCopy';
import { renderPlanMenu, renderPlanMenuFailure } from './PlanMenu';
import { planPageOf, type PlanPage } from './planPage';
import { renderPickList } from './PlanPickList';
import { isRenaming, renderRenameForm, resetPlanRename } from './planRename';
import { TeacherBackBar } from './TeacherBackBar';
import { PLANNING_PATH } from './TeacherDoors';

/**
 * `/t/plans/:planId` (docs/ia/join-class-game-planning.md 5): the activities of a plan that has
 * several, each a card that opens its editor, and "פעילות חדשה". A plan with one activity has no
 * page of its own: the address goes on to the editor. Nothing here starts or opens a game with a
 * class; that is done in "משחקים".
 */

let planId = '';
let library: TeacherLibrary = { plans: [], lessons: [], ready: false };
let games: ClassGame[] = [];
let gamesLoaded = false;
let stops: Unsubscribe[] = [];
/** What the address turned out to be; decided once, so the page does not leave under a click. */
let page: PlanPage | null = null;

const planShown = (): ClassPlan | null => library.plans.find((p) => p.planId === planId) ?? null;

function decide(): void {
	if (page || !library.ready || !gamesLoaded) return;
	page = planPageOf({
		ownsPlan: planShown() !== null,
		hasGames: library.lessons.some((entry) => entry.link.planId === planId),
		activityIds: activeGames(games).map((game) => game.gameId),
		addsActivity: m.route.param('new') === '1',
	});
	if (page.kind === 'editor') {
		m.route.set(gamePathOf(planId, page.gameId), undefined, { replace: true });
	} else if (page.kind === 'games') m.route.set('/t', undefined, { replace: true });
	else if (page.kind === 'activities' && m.route.param('new') === '1') startCreate();
}

const timesPlayed = (gameId: string): number =>
	library.lessons.filter((l: ClassLessonEntry) => l.link.gameId === gameId).length;

function renderHead(plan: ClassPlan): m.Vnode {
	return m('header.page-head', [
		m('.page-head__words', [
			isRenaming(planId)
				? renderRenameForm(plan)
				: m('h1.teacher-home__title', { dir: 'auto' }, plan.title),
			m('p.page-head__sub', t('classPlan.activities_sub')),
			renderPlanMenuFailure(plan),
		]),
		typeof plan.removedAt === 'number'
			? null
			: renderPlanMenu(plan, { addsActivity: false, entries: library.lessons }),
	]);
}

/** An activity on the lists, its done line once archived here, or nothing. */
function renderActivity(plan: ClassPlan, game: ClassGame): m.Children {
	const target = { kind: 'game', planId, gameId: game.gameId } as const;
	if (wasArchivedHere(target)) return renderArchivedActivity(game);
	const listed = typeof game.removedAt !== 'number' || isRestoredHere(target);

	return listed ? renderActivityCard(plan.title, game, timesPlayed(game.gameId)) : null;
}

function renderSources(): m.Children {
	const shown = copySourcesShown();
	if (shown.load === 'idle') void loadCopySources(library);

	return renderPickList({
		...shown,
		onRetry: () => {
			resetPlanCopy();
			void loadCopySources(library);
		},
	});
}

function renderPage(plan: ClassPlan): m.Children {
	const none = activeGames(games).length === 0;
	const cards = games.map((game) => renderActivity(plan, game)).filter((card) => card !== null);

	return [
		typeof plan.removedAt === 'number'
			? renderArchivedStrip('classPlan.archived', { kind: 'plan', planId }, plan.title)
			: null,
		renderHead(plan),
		picking() ? renderSources() : m('ul.plan-rows', cards),
		createIdle(none)
			? m(
					'button.btn.btn--secondary.btn--icon.teacher-home__new',
					{ type: 'button', 'data-action': 'new-game', onclick: () => startCreate() },
					iconLabel('plus', t('game.new')),
				)
			: renderCreate(none),
	];
}

function renderSkeleton(): m.Vnode {
	return m('.teacher-home__skeleton', { 'aria-busy': 'true', 'aria-label': t('plan.loading') });
}

function reset(): void {
	planId = m.route.param('planId') ?? '';
	library = { plans: [], lessons: [], ready: false };
	games = [];
	gamesLoaded = false;
	page = null;
	resetPlanCopy();
	resetPlanRename();
	resetArchiveState();
	resetDeleteState();
	closeMenu();
	resetCreate();
}

export const PlanOverview: m.Component = {
	oninit() {
		setFollowLessonLanguage(false);
		reset();
		configureCreate({
			mode: 'game',
			sourceCount: () => activeGames(games).length,
			blankAllowed: () => true,
			createNew: (title) => createBlankActivity(planId, title, games),
			createCopy: (sourceId, title, newId) =>
				createCopiedActivity(planId, { sourceId, title, newId }, games),
		});
		const uid = getUserState().user?.uid;
		if (!planId || !uid) return;
		const gamesRead = (list: ClassGame[]): void => {
			games = list;
			gamesLoaded = true;
			decide();
			m.redraw();
		};
		stops = [
			// the plan comes from the teacher's own list: one that is not theirs is simply not in it,
			// with no denied read to retry
			watchLibrary(uid, (next) => {
				library = next;
				decide();
				m.redraw();
			}),
			subscribeToGames(planId, uid, gamesRead, () => gamesRead([])),
		];
	},

	onremove() {
		for (const stop of stops) stop();
		stops = [];
		closeMenu();
	},

	view() {
		if (wasDeleted({ kind: 'plan', planId })) {
			m.route.set(PLANNING_PATH);

			return null;
		}
		const plan = planShown();
		if (page?.kind === 'notYours') return m(NotYourLesson);

		return m('.teacher-home.plan-overview', { onkeydown: (e: KeyboardEvent) => onPageEscape(e) }, [
			m(TeacherBackBar, { href: PLANNING_PATH, label: t('teacher.nav.planning') }),
			m(
				'main.teacher-home__body',
				page?.kind === 'activities' && plan ? renderPage(plan) : renderSkeleton(),
			),
			renderArchiveAnnouncer(),
			m(ConfirmDialog),
			m(WizColFooter),
		]);
	},
};
