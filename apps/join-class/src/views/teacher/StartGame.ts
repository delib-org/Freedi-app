import m from 'mithril';
import '@/styles/teacher.scss';
import '@/styles/mulberry/index.scss';
import type { ClassGame, ClassPlan } from '@freedi/shared-types';
import { WizColFooter } from '@/components/WizColFooter';
import { minutesText } from '@/lib/classroom/needsPlanTime';
import { loadGames } from '@/lib/classPlans';
import type { Unsubscribe } from '@/lib/firebase';
import { t } from '@/lib/i18n';
import { START_FROM_PLANNING } from '@/lib/lessonLinks';
import { FILTER_NO_CLASS } from '@/lib/planTree';
import { libraryPlan, readLibrary } from '@/lib/planLibrary';
import { captureException } from '@/lib/sentry';
import { setFollowLessonLanguage } from '@/lib/store';
import { watchLibrary, type TeacherLibrary } from '@/lib/teacherLibrary';
import { getUserState } from '@/lib/user';
import { ClassForm } from './ClassForm';
import {
	closeClassForm,
	formState,
	openClassForm,
	preferClass,
	switchActivity,
} from './classFormState';
import { coverOf } from './CoverControl';
import { renderCover } from './gameCover';
import { renderPlanChips } from './PlanCard';
import { canPlay, planFactsOf } from './planRowFacts';
import { firstActivity, startableActivities } from './startActivities';
import { TEACHER_HOME_PATH } from './TeacherBackBar';
import { PLANNING_PATH, type DoorId } from './TeacherDoors';
import { TeacherHomeHeader } from './TeacherHomeHeader';

/**
 * "מתחילים משחק", `/t/start/:planId` (docs/ia/join-class-start-from-plan.md): the plan is chosen, now
 * the class, and next the code for the students. A page of its own, so nothing else is on it. A plan
 * with several activities asks which one first. The game is made only by the form's button.
 */

let planId = '';
let library: TeacherLibrary = { plans: [], lessons: [], ready: false };
let activities: ClassGame[] = [];
let load: 'loading' | 'ready' | 'error' = 'loading';
let chosenId: string | null = null;
let stop: Unsubscribe | null = null;
/** Each visit reads for itself; an answer that lands after the teacher left is dropped. */
let visit = 0;

function planShown(): ClassPlan | null {
	const plan = library.plans.find((p) => p.planId === planId) ?? libraryPlan(planId)?.plan;

	return plan && typeof plan.removedAt !== 'number' ? plan : null;
}

const cameFromPlanning = (): boolean => m.route.param('from') === START_FROM_PLANNING;

/** Her own activities of the plan, or those of a plan in the games library that can be played now. */
async function activitiesOf(uid: string): Promise<ClassGame[]> {
	const own = await loadGames(planId, uid);
	if (own.length > 0) return startableActivities(own);
	if (!libraryPlan(planId)) await readLibrary();
	const shared = libraryPlan(planId);

	return shared ? shared.games.filter((game) => canPlay(shared.plan.title, game)) : [];
}

async function readActivities(uid: string): Promise<void> {
	const mine = visit;
	load = 'loading';
	try {
		const games = await activitiesOf(uid);
		if (mine !== visit) return;
		activities = games;
		const first = firstActivity(
			planShown()?.title ?? games[0]?.title ?? '',
			activities,
			m.route.param('game'),
		);
		chosenId = first?.gameId ?? null;
		if (first) openClassForm(first.gameId, first.title, planId);
		load = 'ready';
	} catch (err) {
		captureException(err, { operation: 'startGame.readActivities', planId });
		if (mine === visit) load = 'error';
	} finally {
		m.redraw();
	}
}

function chooseActivity(game: ClassGame): void {
	if (formState().busy || game.gameId === chosenId) return;
	chosenId = game.gameId;
	switchActivity(game.gameId, game.title, planId);
}

function renderBack(): m.Children {
	const [href, name] = cameFromPlanning()
		? [PLANNING_PATH, t('teacher.nav.planning')]
		: [TEACHER_HOME_PATH, t('teacher.home.title')];

	return m(m.route.Link, { class: 'start-game__back', href, 'data-action': 'back' }, [
		m('span.start-game__chevron', { 'aria-hidden': 'true' }, '‹'),
		t('teacher.back.to', { name }),
	]);
}

/** Where we are: the plan is chosen, the class is being chosen, the code comes next. */
function renderSteps(): m.Vnode {
	const step = (key: string, mark: string, state: 'done' | 'now' | 'next'): m.Vnode =>
		m(
			'li.start-steps__step',
			{
				class: `start-steps__step--${state}`,
				'aria-current': state === 'now' ? 'step' : undefined,
			},
			[m('span.start-steps__mark', { 'aria-hidden': 'true' }, mark), t(key)],
		);

	return m('ol.start-steps', { 'aria-label': t('teacher.start.steps') }, [
		step('teacher.start.step_plan', '✓', 'done'),
		step('teacher.start.step_class', '2', 'now'),
		step('teacher.start.step_code', '3', 'next'),
	]);
}

function renderPlan(plan: ClassPlan, chosen: ClassGame | null): m.Vnode {
	const facts = planFactsOf(plan.title, chosen ? [chosen] : undefined);
	const minutes = facts?.totalSeconds
		? t('plan.steps.minutes', { n: minutesText(facts.totalSeconds) })
		: '';

	return m('.plan-head', { 'data-start-plan': plan.planId }, [
		renderCover(facts?.kind ?? 'classic', 'small', coverOf(plan)),
		m('.plan-head__body', [
			m('h2.plan-head__title', { dir: 'auto' }, plan.title),
			renderPlanChips(facts, minutes),
		]),
	]);
}

/** "איזו פעילות?", only when the plan has two or more. */
function renderActivities(): m.Children {
	if (activities.length < 2) return null;

	return m('section.start-game__activities', { 'aria-labelledby': 'start-activity' }, [
		m('h2.class-form__title', { id: 'start-activity' }, t('teacher.lesson.game_label')),
		m(
			'.class-form__pills',
			{ role: 'group', 'aria-labelledby': 'start-activity' },
			activities.map((game) =>
				m(
					'button.class-form__pill',
					{
						key: game.gameId,
						type: 'button',
						disabled: formState().busy,
						'aria-pressed': game.gameId === chosenId ? 'true' : 'false',
						'data-activity': game.gameId,
						onclick: () => chooseActivity(game),
					},
					m('bdi', { dir: 'auto' }, game.title),
				),
			),
		),
	]);
}

function renderNotice(textKey: string, action: m.Children): m.Vnode {
	return m('.start-game__notice', { role: 'alert' }, [m('p', t(textKey)), action]);
}

function renderBody(): m.Children {
	if (load === 'error') {
		const uid = getUserState().user?.uid;

		return renderNotice(
			'teacher.copy.failed',
			m(
				'button.btn.btn--secondary',
				{ type: 'button', onclick: () => (uid ? void readActivities(uid) : undefined) },
				t('plan.error.retry'),
			),
		);
	}
	if (load === 'loading' || !library.ready) {
		return m('.teacher-home__skeleton', { 'aria-busy': 'true', 'aria-label': t('plan.loading') });
	}
	const plan = planShown();
	const chosen = activities.find((game) => game.gameId === chosenId) ?? null;
	if (!plan || !chosen) {
		return renderNotice(
			'teacher.start.not_found',
			m(m.route.Link, { class: 'btn btn--secondary', href: PLANNING_PATH }, [
				t('teacher.nav.planning'),
			]),
		);
	}

	return [
		renderPlan(plan, chosen),
		renderActivities(),
		m(ClassForm, { planId, gameId: chosen.gameId }),
	];
}

/** The class she came from ("מתחילים משחק" on a class page): chosen already when the form opens. */
function preferClassFromAddress(): void {
	const classId = m.route.param('for');
	if (!classId) preferClass(undefined);
	else preferClass(classId === FILTER_NO_CLASS ? null : classId);
}

export const StartGame: m.Component = {
	oninit() {
		visit += 1;
		setFollowLessonLanguage(false);
		planId = m.route.param('planId') ?? '';
		library = { plans: [], lessons: [], ready: false };
		activities = [];
		chosenId = null;
		load = 'loading';
		closeClassForm();
		preferClassFromAddress();
		const uid = getUserState().user?.uid;
		if (!uid) return;
		stop = watchLibrary(uid, (next) => {
			library = next;
			m.redraw();
		});
		void readActivities(uid);
	},

	onremove() {
		visit += 1;
		stop?.();
		stop = null;
		closeClassForm();
		preferClass(undefined);
	},

	view() {
		const door: DoorId = cameFromPlanning() ? 'planning' : 'games';

		return m('.teacher-home', [
			m(TeacherHomeHeader, { current: door }),
			m('main.teacher-home__body.start-game', [
				m('header.start-game__head', [
					renderBack(),
					m('h1.teacher-home__title', t('teacher.lesson.new')),
					renderSteps(),
				]),
				renderBody(),
			]),
			m(WizColFooter),
		]);
	},
};
