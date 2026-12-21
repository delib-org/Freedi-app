import m from 'mithril';
import '@/styles/teacher.scss';
import '@/styles/mulberry/index.scss';
import type { Statement } from '@freedi/shared-types';
import { t } from '@/lib/i18n';
import { setFollowLessonLanguage } from '@/lib/store';
import { getGame, getPlanMain } from './planSource';
import { renderArchivedStrip, resetArchiveState } from './ArchiveControl';
import { TeacherBackBar, type TeacherBackBarAttrs } from './TeacherBackBar';
import { createLeaveGuard } from './leaveGuard';
import { classNameOf, lessonNameOf, planPathOf } from '@/lib/lessonLinks';
import { ClassForm, closeClassForm, isClassFormOpen } from './ClassForm';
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
import { goToPart, renderIndex, resetPlanParts, setShownParts } from './planParts';
import { PART_IDS, PLAN_KIND, kindOf, partsOfKind, type PartId } from './planKinds';
import { missingParts, planStateOf, type PlanState } from './planReadinessView';
import { PlanStateLine } from './PlanStateLine';
import { renderRulesPart } from './PlanPartRules';
import { renderStepsPart } from './PlanPartSteps';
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

function renderBody(
	mainId: string,
	game: { planId: string; gameId: string } | null,
	plan: PlanState | null,
): m.Children {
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
	if (plan) return renderNeedsBody(challenge, plan);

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

/** The parts of a needs game: its question and videos, the sides, the rules, the steps and time, the language. */
function renderNeedsBody(challenge: Statement | undefined, state: PlanState): m.Children {
	const missing = missingParts(state.lines);

	return [
		renderQuestionPart({
			needs: true,
			extraMissing: missing.has('question'),
			challenge,
			hasTableQuestions: true,
			addTableQuestion: () => undefined,
		}),
		renderSidesPart(true, missing.has('sides')),
		renderRulesPart(),
		renderStepsPart(),
		renderLookPart(),
	];
}

/** The route names a game (`/t/plans/:planId/games/:gameId`) rather than a lesson. */
function routeGame(): { planId: string; gameId: string } | null {
	const planId = m.route.param('planId');
	const gameId = m.route.param('gameId');

	return planId && gameId ? { planId, gameId } : null;
}

/**
 * One level up: a game goes to its plan (named after the plan); a lesson's own questions
 * go to the lesson's console (named after the lesson, as the teacher called it).
 */
function backTarget(
	game: { planId: string; gameId: string } | null,
	mid: string,
	planTitle: string,
): TeacherBackBarAttrs {
	if (game) return { href: planPathOf(game.planId), label: planTitle || t('classPlan.parent') };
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
		closeClassForm();
		const game = routeGame();
		if (game) {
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
		closeClassForm();
	},

	view() {
		const game = routeGame();
		const mid = game ? game.gameId : (m.route.param('mid') ?? getMainId());
		if (getLoad() === 'denied') return m(NotYourLesson);
		const ready = getLoad() === 'ready';
		const planTitle = getGamePlanTitle();
		const questionMissing = ready && !getPlan().challenge && getCreatingChallenge() === null;
		const snapshot = getGame()?.snapshot;
		const needs = snapshot !== undefined && kindOf(snapshot) === PLAN_KIND.needs;
		const state = needs && snapshot ? planStateOf(planTitle, snapshot) : null;
		setShownParts(partsOfKind(needs ? PLAN_KIND.needs : PLAN_KIND.classic));
		const missing: ReadonlySet<PartId> = state
			? missingParts(state.lines)
			: new Set<PartId>(questionMissing ? ['question'] : []);
		if (ready) openPartFromRoute();

		return m('.plan', [
			m(TeacherBackBar, {
				...backTarget(game, mid, planTitle),
				onLeave: (href) => void leaveGuard.leave(href),
			}),
			renderPlanHeader(
				ready,
				renderIndex(missing),
				state ? m(PlanStateLine, { state, onPart: goToPart }) : null,
			),
			m('main.plan__body', [
				game && ready && typeof getGame()?.removedAt === 'number'
					? renderArchivedStrip(
							'game.archived',
							{ kind: 'game', planId: game.planId, gameId: game.gameId },
							getTitle() || t('plan.title_game'),
						)
					: null,
				game && ready && isClassFormOpen(game.gameId)
					? m(ClassForm, { planId: game.planId, gameId: game.gameId })
					: null,
				renderBody(mid, game, state),
			]),
			ready ? renderPlanBar(mid) : null,
			m('.visually-hidden', { role: 'status', 'aria-live': 'polite' }, getAnnouncement()),
			m(WizColFooter),
		]);
	},
};
