import m from 'mithril';
import { icon, iconLabel } from './ConsoleIcon';
import { resetLessonActions } from './LessonActions';
import '@/styles/teacher.scss';
import '@/styles/mulberry/index.scss';
import { getRandomUID } from '@freedi/shared-types';
import { getUserState, signOut } from '@/lib/user';
import { claimInvitations } from '@/lib/teacherAccess';
import { getLang, t } from '@/lib/i18n';
import { setFollowLessonLanguage } from '@/lib/store';
import { WizColFooter } from '@/components/WizColFooter';
import { BrandLogo } from '@/components/BrandLogo';
import type { Unsubscribe } from '@/lib/firebase';
import { activeGames, ensurePlan, loadGames, writeGame } from '@/lib/classPlans';
import type { ClassGame } from '@freedi/shared-types';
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
import { filterLessons } from './homeHelpers';
import { renderClasses, renderCurrent, renderPlanCard, renderRecent } from './homeSections';
import {
	configureCreate,
	createIdle,
	onPageEscape,
	renderCreate,
	resetCreate,
	startCreate,
} from './HomeCreate';
import { captureException } from '@/lib/sentry';
import {
	closeLessonPicker,
	isPickerNaming,
	isPickerOpen,
	back as pickerBack,
	openLessonPicker,
	renderPicker,
} from './LessonPicker';
import { preferClass } from './ClassForm';
import { PLAN_FILTER_FROM } from './lessonPickerFlow';
import { openClassDesk } from './ClassDesk';

let library: TeacherLibrary = { plans: [], lessons: [], ready: false };
let unsub: Unsubscribe | null = null;
let filterText = '';
/** Games per plan, read once per plan change (the plan doc's `lastUpdate` moves when a game is added). */
const gameCounts = new Map<
	string,
	{ stamp: number; count: number | null | undefined; games?: ClassGame[] }
>();
/** A stamp no plan doc has, so a failed count read is tried again on the next update. */
const FAILED_STAMP = -1;
/** The rows the view last drew, for the picker's open (it opens from a click, outside the view). */
let currentRows: PlanRow[] = [];
/**
 * `/t?for=<classId>` ("+ שיעור עם כיתה" on a class screen): open the lesson picker, with that
 * class chosen, once the library is read. `__none` stands for "בלי כיתה".
 */
let startFor: string | null = null;
/** Ids of the plan and first game being made; kept until it succeeds so a retry reuses them. */
let pendingIds: { planId: string; gameId: string } | null = null;

function accountName(): string {
	const user = getUserState().user;

	return user?.displayName || user?.email || '';
}

async function handleSignOut(): Promise<void> {
	try {
		await signOut();
	} catch (err) {
		console.error('[TeacherHome] sign-out failed:', err);
	}
	m.route.set('/');
}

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

function refreshCounts(rows: readonly PlanRow[]): void {
	const uid = getUserState().user?.uid;
	if (!uid) return;
	for (const row of rows) {
		if (!row.doc) continue;
		const stamp = row.doc.lastUpdate;
		if (gameCounts.get(row.planId)?.stamp === stamp) continue;
		const known = gameCounts.get(row.planId);
		gameCounts.set(row.planId, { stamp, count: known?.count, games: known?.games });
		loadGames(row.planId, uid)
			.then((games) => {
				gameCounts.set(row.planId, { stamp, count: activeGames(games).length, games });
				m.redraw();
			})
			.catch((err: unknown) => {
				captureException(err, { operation: 'teacherHome.countGames', planId: row.planId });
				// Known-but-failed: the picker still lists the plan (picking it reads again and
				// reports its own failure); the stale stamp makes the next library update retry.
				gameCounts.set(row.planId, { stamp: FAILED_STAMP, count: null });
				m.redraw();
			});
	}
}

function removedGames(): Map<string, readonly ClassGame[]> {
	const byPlan = new Map<string, readonly ClassGame[]>();
	for (const [planId, known] of gameCounts) if (known.games) byPlan.set(planId, known.games);

	return byPlan;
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
			onkeydown: (e: KeyboardEvent) => {
				// the first Escape clears the text; with none left it goes back a step (page handler)
				if (e.key === 'Escape' && filterText) {
					filterText = '';
					e.stopPropagation();
				}
			},
		}),
		m(
			'.visually-hidden',
			{ role: 'status', 'aria-live': 'polite' },
			t('teacher.home.filter_count', { n: shown }),
		),
	];
}

/** "+ תוכנית משחק חדשה": the name form under the toolbar; it drops the lesson picker. */
function openAddPlan(): void {
	closeLessonPicker();
	resetCreate();
	startCreate();
}

/** "+ שיעור עם כיתה": the picker under the toolbar; it drops the plan name form. */
function openAddLesson(): void {
	resetCreate();
	openLessonPicker({ rows: currentRows, countOf: (id) => gameCounts.get(id)?.count });
}

/**
 * The two ways to start, together. Both hide while one of their forms is open (the form has its
 * own buttons). "A lesson with a class" is the page's main action only when there is no current
 * lesson: with one, the solid button is "המשך לשיעור" on its card.
 */
function renderToolbar(hasCurrent: boolean): m.Children {
	const planFormOpen = !isPickerNaming() && !createIdle(false);
	const formOpen = isPickerOpen() || planFormOpen;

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
					m(
						'button.btn.btn--secondary.btn--icon.teacher-home__new',
						{ type: 'button', 'data-action': 'add-plan', onclick: () => openAddPlan() },
						iconLabel('plus', t('teacher.new')),
					),
				]),
		isPickerOpen() ? m('.teacher-home__create', renderPicker()) : null,
		planFormOpen ? renderCreate(false) : null,
	];
}

function renderPlans(rows: PlanRow[]): m.Vnode {
	const filtering = rows.length > PLAN_FILTER_FROM;
	const shown = filtering ? filterLessons(rows, filterText) : rows;

	return m('section.teacher-home__plans', { 'aria-labelledby': 'plans-title' }, [
		m(
			'.teacher-home__section-head',
			m('h2.teacher-home__section-title', { id: 'plans-title' }, [
				icon('book'),
				t('classPlan.list_title'),
			]),
		),
		filtering ? renderFilter(shown.length) : null,
		filtering && shown.length === 0
			? m('p.teacher-home__empty', t('teacher.home.filter_none'))
			: null,
		m(
			'ul.teacher-home__list',
			shown.map((row) => renderPlanCard(row, gameCounts.get(row.planId)?.games, library.lessons)),
		),
	]);
}

function renderLists(rows: PlanRow[]): m.Children {
	if (!library.ready) {
		return m('.teacher-home__skeleton', { 'aria-busy': 'true', 'aria-label': t('plan.loading') });
	}
	const archive = renderArchiveSection(
		buildRemoved(library.lessons, library.plans, removedGames()),
		library.lessons,
	);
	// No plans yet: the name form is already open (the "+" buttons would only repeat it).
	if (rows.length === 0) return [renderCreate(true), archive];
	const shown = withArchivedHere(library.plans, library.lessons);
	const listed = listedLessons(shown.lessons, shown.plans);
	const now = Date.now();

	return [
		renderCurrent(listed, now),
		renderToolbar(currentLessons(listed, now).length > 0),
		renderRecent(listed, now),
		renderClasses(listed),
		renderPlans(rows),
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
		filterText = '';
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
		const name = accountName();

		return m('.teacher-home', { onkeydown: (e: KeyboardEvent) => onEscape(e) }, [
			m('header.teacher-home__header', [
				m(BrandLogo, { size: 40, className: 'teacher-home__logo' }),
				name ? m('p.teacher-home__account', t('teacher.account', { name })) : null,
				m(
					'button.btn.btn--tertiary.btn--small.teacher-home__signout',
					{ type: 'button', onclick: () => void handleSignOut() },
					t('teacher.signout'),
				),
			]),
			m('main.teacher-home__body', [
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
