import m from 'mithril';
import '@/styles/teacher.scss';
import '@/styles/mulberry/index.scss';
import { WizColFooter } from '@/components/WizColFooter';
import { t } from '@/lib/i18n';
import { setFollowLessonLanguage } from '@/lib/store';
import { claimInvitations } from '@/lib/teacherAccess';
import { getUserState } from '@/lib/user';
import type { Unsubscribe } from '@/lib/firebase';
import { buildPlanRows, type PlanRow } from '@/lib/planTree';
import { buildRemoved, removedPlanning } from '@/lib/removedItems';
import { watchLibrary, type TeacherLibrary } from '@/lib/teacherLibrary';
import { ConfirmDialog } from './ConfirmDialog';
import { resetDeleteState, withoutDeleted } from './DeleteControl';
import { resetCoverState } from './CoverControl';
import { renderArchiveAnnouncer, resetArchiveState, withArchivedHere } from './ArchiveControl';
import { renderArchiveSection, resetArchiveSection } from './ArchiveSection';
import { PLAN_FILTER_FROM, filterLessons } from './homeHelpers';
import { closeMenu } from './foldedMenu';
import { renderPlanCard } from './PlanCard';
import { PlanCreate, resetPlanCreate } from './PlanCreate';
import { resetPlanRename } from './planRename';
import { gamesOfPlan, invalidateGames, refreshCounts, removedGamesByPlan } from './planGamesCache';
import { PlanLibrary, openLibrary } from './PlanLibrary';
import { TeacherHomeHeader } from './TeacherHomeHeader';

/**
 * "תכנון משחק", `/t/plans` (docs/ia/join-class-game-planning.md 4, 7.2): the games she planned,
 * each with its kind, whether it is ready to play, and how long it takes; and "משחק חדש", the
 * creation step ("איזה משחק בא לכם?"), which takes the page on `/t/plans?new=1`. With no plan
 * yet the creation step is what opens.
 */

let library: TeacherLibrary = { plans: [], lessons: [], ready: false };
let unsub: Unsubscribe | null = null;
let filterText = '';
let creating = false;

/** The pressed button leaves the screen: the keyboard goes on from what came in its place. */
function focusSoon(selector: string): void {
	window.setTimeout(() => {
		m.redraw.sync();
		document.querySelector<HTMLElement>(selector)?.focus();
	}, 0);
}

function openCreate(): void {
	resetPlanCreate();
	creating = true;
	window.history.replaceState(window.history.state, '', '/t/plans?new=1');
	focusSoon('.plan-kind__radio:checked');
}

function closeCreate(): void {
	creating = false;
	resetPlanCreate();
	window.history.replaceState(window.history.state, '', '/t/plans');
	focusSoon('[data-action="new-plan"]');
}

function renderFilter(shown: number): m.Children {
	return [
		m('input.teacher-home__filter', {
			type: 'search',
			value: filterText,
			placeholder: t('teacher.home.filter'),
			'aria-label': t('teacher.home.filter'),
			oninput: (e: Event) => {
				filterText = (e.target as HTMLInputElement).value;
			},
		}),
		m(
			'.visually-hidden',
			{ role: 'status', 'aria-live': 'polite' },
			t('teacher.home.filter_count', { n: shown }),
		),
	];
}

function renderHead(): m.Vnode {
	return m('header.page-head', [
		m('.page-head__words', [
			m('h1.teacher-home__title', t('classPlan.heading')),
			m('p.page-head__sub', t('classPlan.sub')),
		]),
		m(
			'button.btn.btn--gold',
			{ type: 'button', 'data-action': 'new-plan', onclick: openCreate },
			t('classPlan.new'),
		),
	]);
}

function renderList(rows: PlanRow[]): m.Vnode {
	const filtering = rows.length > PLAN_FILTER_FROM;
	const shown = filtering ? filterLessons(rows, filterText) : rows;

	return m('section.teacher-home__plans', { 'aria-labelledby': 'plans-title' }, [
		m('.teacher-home__section-head', [
			m('h2.teacher-home__section-title', { id: 'plans-title' }, t('classPlan.list_title')),
			filtering ? renderFilter(shown.length) : null,
		]),
		shown.length === 0 ? m('p.teacher-home__empty', t('teacher.home.filter_none')) : null,
		m(
			'ul.plan-rows',
			shown.map((row) => renderPlanCard(row, gamesOfPlan(row.planId), library.lessons)),
		),
	]);
}

function renderPlans(): m.Children {
	const kept = withoutDeleted(library.plans, library.lessons);
	const shownItems = withArchivedHere(kept.plans, kept.lessons);
	// an old game that no plan stands behind has nothing to plan: it is only in "משחקים"
	const rows = buildPlanRows(shownItems.lessons, shownItems.plans).filter(
		(row) => row.doc !== null,
	);
	refreshCounts(rows);
	const empty = rows.length === 0;
	if (creating) return m(PlanCreate, empty ? {} : { onCancel: closeCreate });

	return [
		empty ? m(PlanCreate) : [renderHead(), renderList(rows)],
		m(PlanLibrary, { lessons: shownItems.lessons }),
		renderArchiveSection(
			removedPlanning(buildRemoved(library.lessons, library.plans, removedGamesByPlan())),
			{ entries: library.lessons },
		),
	];
}

export const PlansHome: m.Component = {
	oninit() {
		setFollowLessonLanguage(false);
		library = { plans: [], lessons: [], ready: false };
		filterText = '';
		creating = m.route.param('new') === '1';
		resetPlanCreate();
		invalidateGames();
		resetArchiveState();
		closeMenu();
		resetPlanRename();
		resetDeleteState();
		resetCoverState();
		resetArchiveSection();
		const uid = getUserState().user?.uid;
		if (!uid) return;
		void claimInvitations(uid);
		openLibrary();
		unsub?.();
		unsub = watchLibrary(uid, (next) => {
			library = next;
			refreshCounts(buildPlanRows(next.lessons, next.plans));
			m.redraw();
		});
	},

	onremove() {
		unsub?.();
		unsub = null;
	},

	view() {
		return m('.teacher-home.plans-home', [
			m(TeacherHomeHeader, { current: 'planning' }),
			m('main.teacher-home__body', [
				library.ready
					? renderPlans()
					: m('.teacher-home__skeleton', { 'aria-busy': 'true', 'aria-label': t('plan.loading') }),
				renderArchiveAnnouncer(),
			]),
			m(WizColFooter),
			m(ConfirmDialog),
		]);
	},
};
