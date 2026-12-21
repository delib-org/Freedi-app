import m from 'mithril';
import '@/styles/teacher.scss';
import '@/styles/mulberry/index.scss';
import type { ClassGame } from '@freedi/shared-types';
import { t } from '@/lib/i18n';
import { setFollowLessonLanguage } from '@/lib/store';
import { getGame, getPlanMain } from './planSource';
import { renderArchiveAnnouncer, renderArchivedStrip, resetArchiveState } from './ArchiveControl';
import { TeacherBackBar, type TeacherBackBarAttrs } from './TeacherBackBar';
import { createLeaveGuard } from './leaveGuard';
import { classNameOf, lessonNameOf } from '@/lib/lessonLinks';
import { ConfirmDialog } from './ConfirmDialog';
import { resetDeleteState } from './DeleteControl';
import {
	closeEditorPlan,
	editorBack,
	editorPlan,
	openEditorPlan,
	renderPlanArchivedStrip,
	wasPlanDeleted,
} from './editorPlan';
import { closeMenu } from './foldedMenu';
import { resetPlanRename } from './planRename';
import { PLANNING_PATH } from './TeacherDoors';
import { NotYourLesson } from './NotYourLesson';
import { WizColFooter } from '@/components/WizColFooter';
import {
	addNewCard,
	flushAll,
	getAnnouncement,
	getCreatingChallenge,
	getGamePlanTitle,
	getLoad,
	getMainId,
	getPlan,
	getTitle,
	hasAnyError,
	openGame,
	openPlan,
	teardownPlan,
} from './planController';
import { PlanChallengeWarning } from './PlanChallengeWarning';
import { renderPlanBar } from './planBar';
import { renderPlanHeader } from './planHeader';
import { goToPart, renderIndex, resetPlanParts } from './planParts';
import { NeedsEditor } from './needsEditor/NeedsEditor';
import { PART_IDS, PLAN_KIND, kindOf, type PartId } from './planKinds';
import { planStateOf } from './planReadinessView';
import { renderQuestionPart } from './PlanPartQuestion';
import { renderSidesPart } from './PlanSides';
import { renderTalkPart } from './PlanPartTalk';
import { renderLookPart } from './PlanPartLook';

function renderSkeleton(): m.Vnode {
	return m('.plan__skeleton', { 'aria-busy': 'true', 'aria-label': t('plan.loading') }, [
		m('.plan__skeleton-block.plan__skeleton-block--tall'),
		m('.plan__skeleton-block'),
		m('.plan__skeleton-block'),
		m('.plan__skeleton-block'),
	]);
}

function renderBody(mainId: string, game: { planId: string; gameId: string } | null): m.Children {
	const state = getLoad();
	if (state === 'loading') return renderSkeleton();
	if (state === 'error') {
		return m('.plan__load-error', { role: 'alert' }, [
			m('p', t('plan.error.load')),
			m(
				'button.btn.btn--primary',
				{
					type: 'button',
					onclick: () => void (game ? openGame(game.planId, game.gameId) : openPlan(mainId)),
				},
				t('plan.error.retry'),
			),
		]);
	}
	const { challenge, guiding } = getPlan();
	// A draft may be saved without it, but the lesson cannot start (the console refuses).
	const missing = !challenge && getCreatingChallenge() === null;

	return [
		missing ? m(PlanChallengeWarning) : null,
		renderQuestionPart({
			challenge,
			hasTableQuestions: guiding.length > 0,
			addTableQuestion: addNewCard,
		}),
		renderSidesPart(),
		renderTalkPart(guiding),
		renderLookPart(),
	];
}

/** A needs game is prepared in four steps of its own, a screen each. */
function renderNeeds(game: ClassGame): m.Children {
	const planTitle = editorPlan()?.title ?? getGamePlanTitle();

	return m(NeedsEditor, { game, planTitle, state: planStateOf(planTitle, game.snapshot) });
}

/** Today's game (and a lesson's own questions): the four parts on one page. */
function renderClassic(mid: string, game: { planId: string; gameId: string } | null): m.Children {
	const ready = getLoad() === 'ready';
	const questionMissing = ready && !getPlan().challenge && getCreatingChallenge() === null;
	if (ready) openPartFromRoute();

	return [
		renderPlanHeader(ready, renderIndex(new Set<PartId>(questionMissing ? ['question'] : []))),
		renderBody(mid, game),
		ready ? renderPlanBar(mid) : null,
	];
}

function renderArchivedGame(game: ClassGame | null): m.Children {
	if (typeof game?.removedAt !== 'number') return null;
	const { planId, gameId } = game;

	return renderArchivedStrip(
		'game.archived',
		{ kind: 'game', planId, gameId },
		getTitle() || t('plan.title_game'),
	);
}

/** The route names a game (`/t/plans/:planId/games/:gameId`) rather than a lesson. */
function routeGame(): { planId: string; gameId: string } | null {
	const planId = m.route.param('planId');
	const gameId = m.route.param('gameId');

	return planId && gameId ? { planId, gameId } : null;
}

/**
 * One level up: a plan's editor goes to the planning it belongs to; a lesson's own questions go
 * to the lesson's console (named after the lesson, as the teacher called it).
 */
function backTarget(isGame: boolean, mid: string): TeacherBackBarAttrs {
	if (isGame) return editorBack();
	const main = getPlanMain();

	return {
		href: `/t/${mid}`,
		label: main ? lessonNameOf(main) : t('plan.back'),
		// a game belongs to no class; a lesson's own questions name the lesson's class
		lessonClass: main ? classNameOf(main) : undefined,
	};
}

// Both bar links save what is being typed before they leave (IA 14.5).
const leaveGuard = createLeaveGuard({
	flush: flushAll,
	hasError: hasAnyError,
	navigate: (href) => m.route.set(href),
});

/** The last `?focus=<part>` this screen opened: a gap's link sets it, the part is brought into view once. */
let openedFocus = '';

function openPartFromRoute(): void {
	const focus = m.route.param('focus') ?? '';
	if (focus === openedFocus) return;
	openedFocus = focus;
	const part = (PART_IDS as readonly string[]).includes(focus) ? (focus as PartId) : null;
	if (part) window.setTimeout(() => goToPart(part), 0);
}

export const PlanScreen: m.Component = {
	oninit() {
		leaveGuard.reset();
		openedFocus = '';
		resetArchiveState();
		resetPlanParts();
		setFollowLessonLanguage(false);
		resetDeleteState();
		resetPlanRename();
		closeMenu();
		const game = routeGame();
		if (game) {
			openEditorPlan(game.planId);
			void openGame(game.planId, game.gameId);

			return;
		}
		const mid = m.route.param('mid');
		if (!mid) {
			m.route.set('/t');

			return;
		}
		void openPlan(mid);
	},

	onremove() {
		teardownPlan();
		closeEditorPlan();
		closeMenu();
	},

	view() {
		const game = routeGame();
		const mid = game ? game.gameId : (m.route.param('mid') ?? getMainId());
		if (game && wasPlanDeleted()) {
			m.route.set(PLANNING_PATH);

			return null;
		}
		if (getLoad() === 'denied') return m(NotYourLesson);
		const loaded = getLoad() === 'ready' ? getGame() : null;
		const needs = loaded !== null && kindOf(loaded.snapshot) === PLAN_KIND.needs;

		return m('.plan', { class: needs ? 'plan--needs' : '' }, [
			m(TeacherBackBar, {
				...backTarget(game !== null, mid),
				onLeave: (href) => void leaveGuard.leave(href),
			}),
			m('main.plan__body', [
				renderPlanArchivedStrip(),
				renderArchivedGame(loaded),
				needs && loaded ? renderNeeds(loaded) : renderClassic(mid, game),
			]),
			m('.visually-hidden', { role: 'status', 'aria-live': 'polite' }, getAnnouncement()),
			renderArchiveAnnouncer(),
			m(ConfirmDialog),
			m(WizColFooter),
		]);
	},
};
