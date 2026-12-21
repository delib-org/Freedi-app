import m from 'mithril';
import '@/styles/teacher.scss';
import '@/styles/mulberry/index.scss';
import { WizColFooter } from '@/components/WizColFooter';
import { t } from '@/lib/i18n';
import { setFollowLessonLanguage } from '@/lib/store';
import { claimInvitations } from '@/lib/teacherAccess';
import { getUserState } from '@/lib/user';
import type { Unsubscribe } from '@/lib/firebase';
import { buildPlanRows } from '@/lib/planTree';
import { buildRemoved } from '@/lib/removedItems';
import { watchLibrary, type TeacherLibrary } from '@/lib/teacherLibrary';
import { ConfirmDialog } from './ConfirmDialog';
import { resetDeleteState, withoutDeleted } from './DeleteControl';
import { renderArchiveAnnouncer, resetArchiveState, withArchivedHere } from './ArchiveControl';
import { renderArchiveSection, resetArchiveSection } from './ArchiveSection';
import { iconLabel } from './ConsoleIcon';
import { filterLessons } from './homeHelpers';
import { renderPlanCard } from './homeSections';
import { resetLessonActions } from './LessonActions';
import { PLAN_FILTER_FROM } from './lessonPickerFlow';
import { PlanCreate, resetPlanCreate } from './PlanCreate';
import { gamesOfPlan, invalidateGames, refreshCounts, removedGamesByPlan } from './planGamesCache';
import { TeacherDoors } from './TeacherDoors';
import { TeacherHomeHeader } from './TeacherHomeHeader';

/**
 * "תכנון משחק", `/t/plans` (docs/ia/join-class-game-planning.md 4, 7.2): the games she planned,
 * each with its kind, whether it is ready to play, and how long it takes; and "משחק חדש", the
 * creation step ("איזה משחק בא לכם?"), in place on `/t/plans?new=1`. With no plan yet the
 * creation step is open from the start.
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

function renderPlans(): m.Children {
	const kept = withoutDeleted(library.plans, library.lessons);
	const shownItems = withArchivedHere(kept.plans, kept.lessons);
	const rows = buildPlanRows(shownItems.lessons, shownItems.plans);
	refreshCounts(rows);
	const filtering = rows.length > PLAN_FILTER_FROM;
	const shown = filtering ? filterLessons(rows, filterText) : rows;
	const archive = renderArchiveSection(
		buildRemoved(library.lessons, library.plans, removedGamesByPlan()),
		library.lessons,
	);
	const empty = rows.length === 0;

	return [
		creating || empty
			? m('.plan-create-box', m(PlanCreate, empty ? {} : { onCancel: closeCreate }))
			: m(
					'button.btn.btn--primary.btn--icon.teacher-home__new-plan',
					{ type: 'button', 'data-action': 'new-plan', onclick: openCreate },
					iconLabel('plus', t('classPlan.new')),
				),
		empty
			? null
			: m('section.teacher-home__plans', { 'aria-labelledby': 'plans-title' }, [
					m(
						'.teacher-home__section-head',
						m('h2.teacher-home__section-title', { id: 'plans-title' }, t('classPlan.list_title')),
					),
					filtering ? renderFilter(shown.length) : null,
					filtering && shown.length === 0
						? m('p.teacher-home__empty', t('teacher.home.filter_none'))
						: null,
					m(
						'ul.teacher-home__list',
						shown.map((row) => renderPlanCard(row, gamesOfPlan(row.planId), library.lessons)),
					),
				]),
		archive,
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
		resetLessonActions();
		resetDeleteState();
		resetArchiveSection();
		const uid = getUserState().user?.uid;
		if (!uid) return;
		void claimInvitations(uid);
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
			m(TeacherHomeHeader),
			m('main.teacher-home__body', [
				m(TeacherDoors, { current: 'planning' }),
				m('h1.teacher-home__title', t('teacher.nav.planning')),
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
