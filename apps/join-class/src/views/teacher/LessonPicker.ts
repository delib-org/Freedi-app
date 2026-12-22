import m from 'mithril';
import type { ClassGame } from '@freedi/shared-types';
import { iconLabel } from './ConsoleIcon';
import { t } from '@/lib/i18n';
import { getUserState } from '@/lib/user';
import { loadGames } from '@/lib/classPlans';
import type { PlanRow } from '@/lib/planTree';
import { captureException } from '@/lib/sentry';
import { minutesText } from '@/lib/classroom/needsPlanTime';
import { filterLessons, sameName } from './homeHelpers';
import { ClassForm } from './ClassForm';
import { closeClassForm, openClassForm, preferClass } from './classFormState';
import { coverUrlOfPlan } from '@/lib/planCovers';
import { renderCover } from './gameCover';
import { renderPlanChips } from './PlanCard';
import type { PlanKind } from './planKinds';
import { planFactsOf } from './planRowFacts';
import { renderCreate, resetCreate, startCreate } from './HomeCreate';
import {
	IDLE_PICKER,
	createReadGuard,
	chooseNewPlan,
	countsKnown,
	listablePlans,
	needsFilter,
	openAt,
	openPicker,
	pickGame,
	pickPlan,
	stepBack,
	type GameCountOf,
	type PickerGame,
	type PickerMove,
	type PickerStep,
	pickerGames,
} from './lessonPickerFlow';

/**
 * "+ שיעור עם כיתה" under "פתוחים עכשיו": which lesson plan, which game when the plan has
 * two or more, then the class form (or a new plan, written first). The steps come from the
 * pure machine in lessonPickerFlow.ts; this file reads the plan's games, draws the step and
 * moves focus. Nothing is written until the class form or the plan name form submits.
 */

/** What the home hands over: its plan rows and how many games each plan has. */
export interface PickerSource {
	rows: readonly PlanRow[];
	countOf: GameCountOf;
	/** The kind of game a plan holds, once its games are read. */
	kindOf: (planId: string) => PlanKind | undefined;
}

let step: PickerStep = IDLE_PICKER;
let games: PickerGame[] = [];
/** The same activities as they were just read, for what the class step says about the one chosen. */
let readGames: ClassGame[] = [];
let filterText = '';
/** The plan whose games are being read. */
let loadingPlanId: string | null = null;
let loadFailed = false;
/** A games read belongs to the round it started in; a step change or close makes it stale. */
const reads = createReadGuard();
let source: PickerSource = { rows: [], countOf: () => undefined, kindOf: () => undefined };

export function isPickerOpen(): boolean {
	return step.kind !== 'idle';
}

/** The name form is the create area's: the home draws it and asks here when to. */
export function isPickerNaming(): boolean {
	return step.kind === 'name';
}

function focusTarget(move: PickerMove): void {
	let selector = '.teacher-home__new-lesson';
	if (move.focus === 'lead') selector = '#picker-lead';
	else if (move.focus === 'input') selector = '#teacher-new-title';
	document.querySelector<HTMLElement>(selector)?.focus();
}

/** Take a move: the new step, side effects of leaving and entering, one redraw, then focus. */
function apply(move: PickerMove): void {
	const leaving = step;
	const next = move.step;
	reads.begin();
	step = next;
	if (leaving.kind === 'class' && next.kind !== 'class') closeClassForm();
	if (leaving.kind === 'name' && next.kind !== 'name') resetCreate();
	if (next.kind === 'name' && leaving.kind !== 'name') startCreate(() => back());
	if (next.kind === 'class') {
		openClassForm(
			next.gameId,
			games.find((g) => g.gameId === next.gameId)?.title ?? '',
			next.planId,
		);
	}
	if (next.kind === 'idle') {
		preferClass(undefined);
		filterText = '';
		games = [];
	}
	loadFailed = false;
	m.redraw.sync();
	focusTarget(move);
}

/** The plan, and which of its activities, that the teacher just finished planning. */
export interface PlanToStart {
	planId: string;
	gameId?: string;
}

/** The plan is there; its activities are read, then "which class?" opens for the one asked for. */
async function openForPlan({ planId, gameId }: PlanToStart, uid: string): Promise<void> {
	loadingPlanId = planId;
	const token = reads.begin();
	try {
		const list = await loadGames(planId, uid);
		if (!reads.isCurrent(token)) return;
		readGames = list;
		games = pickerGames(list);
		loadingPlanId = null;
		apply(openAt(planId, games, gameId));
	} catch (err) {
		captureException(err, { operation: 'lessonPicker.openForPlan', planId });
		if (!reads.isCurrent(token)) return;
		loadingPlanId = null;
		apply(openAt(planId, []));
		loadFailed = true;
		m.redraw();
	}
}

export function openLessonPicker(next: PickerSource, plan?: PlanToStart): void {
	source = next;
	const uid = getUserState().user?.uid;
	if (plan && uid && next.rows.some((row) => row.doc && row.planId === plan.planId)) {
		void openForPlan(plan, uid);

		return;
	}
	const listable = listablePlans(next.rows, next.countOf).length;
	apply(openPicker(step, listable, countsKnown(next.rows, next.countOf)));
}

/** Escape, "ביטול" on a list, or the name/class form's cancel: one step back. */
export function back(): void {
	apply(stepBack(step));
}

/** Leaves the picker without moving focus (the teacher went elsewhere on the page). */
export function closeLessonPicker(): void {
	reads.begin();
	if (step.kind === 'class') closeClassForm();
	if (step.kind === 'name') resetCreate();
	preferClass(undefined);
	step = IDLE_PICKER;
	games = [];
	filterText = '';
	loadFailed = false;
	loadingPlanId = null;
}

async function choosePlan(row: PlanRow): Promise<void> {
	const uid = getUserState().user?.uid;
	if (!uid || loadingPlanId) return;
	loadingPlanId = row.planId;
	loadFailed = false;
	const token = reads.begin();
	m.redraw();
	try {
		const list = await loadGames(row.planId, uid);
		// the teacher went back or closed while the read ran: the answer is not theirs any more
		if (!reads.isCurrent(token)) return;
		readGames = list;
		games = pickerGames(list);
		loadingPlanId = null;
		const move = pickPlan(step, row.planId, games);
		if (move) apply(move);
		else loadFailed = true;
	} catch (err) {
		captureException(err, { operation: 'lessonPicker.loadGames', planId: row.planId });
		if (reads.isCurrent(token)) loadFailed = true;
	} finally {
		if (reads.isCurrent(token)) loadingPlanId = null;
		m.redraw();
	}
}

function chooseGame(gameId: string): void {
	const move = pickGame(step, gameId);
	if (move) apply(move);
}

function addPlan(): void {
	const move = chooseNewPlan(step);
	if (move) apply(move);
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
				// the first Escape clears the text; with none left it steps back (page handler)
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

function lead(key: string): m.Vnode {
	return m('p.teacher-home__lead', { id: 'picker-lead', tabindex: -1 }, t(key));
}

interface Option {
	label: string;
	attrs: Record<string, string>;
	kind: PlanKind | undefined;
	onpick: () => void;
	busy?: boolean;
	/** The plan's AI picture, when it has one (Trello uN2nIiDM). */
	picture?: string;
}

/** One game to choose, with the same cover it has on its card. */
function option({ label, attrs, kind, onpick, busy = false, picture }: Option): m.Vnode {
	return m('li', { key: attrs['data-id'] }, [
		m(
			'button.lesson-picker__option',
			{ type: 'button', ...attrs, disabled: busy, onclick: onpick },
			[
				kind ? renderCover(kind, 'small', { url: picture }) : null,
				m('bdi.lesson-picker__name', { dir: 'auto' }, label),
			],
		),
	]);
}

function renderFailure(): m.Children {
	return loadFailed ? m('.teacher-home__error', { role: 'alert' }, t('teacher.copy.failed')) : null;
}

function renderPlanStep(): m.Vnode {
	const listable = listablePlans(source.rows, source.countOf);
	const filtering = needsFilter(listable.length);
	const shown = filtering ? filterLessons(listable, filterText) : listable;
	const known = countsKnown(source.rows, source.countOf);

	return m('.lesson-picker.teacher-home__form', { key: 'plan' }, [
		lead('teacher.lesson.plan_label'),
		filtering ? renderFilter(shown.length) : null,
		filtering && shown.length === 0
			? m('p.teacher-home__empty', t('teacher.home.filter_none'))
			: null,
		m(
			'ul.lesson-picker__list',
			shown.map((row) =>
				option({
					label: row.title,
					attrs: { 'data-action': 'pick-plan', 'data-id': row.planId },
					kind: source.kindOf(row.planId),
					picture: coverUrlOfPlan(row.planId),
					onpick: () => void choosePlan(row),
					busy: loadingPlanId !== null,
				}),
			),
		),
		known ? null : m('p.teacher-home__help', { role: 'status' }, t('plan.loading')),
		renderFailure(),
		m('.lesson-picker__actions', [
			m(
				'button.btn.btn--secondary.btn--icon',
				{ type: 'button', 'data-action': 'picker-new-plan', onclick: () => addPlan() },
				iconLabel('plus', t('teacher.new')),
			),
			m(
				'button.btn.btn--tertiary',
				{ type: 'button', onclick: () => back() },
				t('teacher.new.cancel'),
			),
		]),
	]);
}

/** A game wears its plan's picture, as on its card in "משחקים". */
function planPictureOfGame(gameId: string): string | undefined {
	const planId = readGames.find((g) => g.gameId === gameId)?.planId;

	return planId ? coverUrlOfPlan(planId) : undefined;
}

function renderGameStep(): m.Vnode {
	return m('.lesson-picker.teacher-home__form', { key: 'game' }, [
		lead('teacher.lesson.game_label'),
		m(
			'ul.lesson-picker__list',
			games.map((g) =>
				option({
					label: g.title,
					attrs: { 'data-action': 'pick-game', 'data-id': g.gameId },
					kind: g.kind,
					picture: planPictureOfGame(g.gameId),
					onpick: () => chooseGame(g.gameId),
				}),
			),
		),
		m('.lesson-picker__actions', [
			m(
				'button.btn.btn--tertiary',
				{ type: 'button', onclick: () => back() },
				t('teacher.new.cancel'),
			),
		]),
	]);
}

/** What is about to be played, with "עם איזו כיתה משחקים?" beside it (board 5). */
function renderClassStep(planId: string, gameId: string): m.Vnode {
	const planTitle = source.rows.find((row) => row.planId === planId)?.title ?? '';
	const game = readGames.find((g) => g.gameId === gameId);
	const facts = planFactsOf(planTitle, game ? [game] : undefined);
	const activity = games.find((g) => g.gameId === gameId)?.title ?? '';
	const minutes = facts?.totalSeconds
		? t('plan.steps.minutes', { n: minutesText(facts.totalSeconds) })
		: '';

	return m('.start-game', { key: 'class', 'data-start-plan': planId }, [
		m('.plan-head', [
			renderCover(facts?.kind ?? source.kindOf(planId) ?? 'classic', 'large', {
				url: coverUrlOfPlan(planId),
			}),
			m('.plan-head__body', [
				m('h2.plan-head__title', { id: 'picker-lead', tabindex: -1, dir: 'auto' }, planTitle),
				activity === '' || sameName(activity, planTitle)
					? null
					: m('p.plan-head__activity', t('classPlan.single_game', { name: activity })),
				renderPlanChips(facts, minutes),
			]),
		]),
		m('.start-game__form', m(ClassForm, { planId, gameId, onBack: () => back() })),
	]);
}

/** The open step, drawn under "פתוחים עכשיו" (null when closed). */
export function renderPicker(): m.Children {
	switch (step.kind) {
		case 'plan':
			return renderPlanStep();
		case 'game':
			return renderGameStep();
		case 'name':
			return renderCreate(false);
		case 'class':
			return renderClassStep(step.planId, step.gameId);
		default:
			return null;
	}
}
