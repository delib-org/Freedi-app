import m from 'mithril';
import type { ReadinessGapKey } from '@freedi/shared-types';
import { gamePathOf } from '@/lib/lessonLinks';
import { addVideoRow } from '../planIntroController';
import { getGame } from '../planSource';
import { firstStep, targetOf, type EditorStep, type EditorTarget } from './editorSteps';

/** Which of the steps is on the screen, and moving to a step or to the field of a missing thing. */

export const STEP_TITLE_ID = 'needs-editor-title';

const FIELD_OF_GAP: Partial<Record<ReadinessGapKey, string>> = {
	question: '.plan-card__text--challenge',
	sideQuestion: '#needs-side-question',
	sideAClaim: '#needs-claim-a',
	sideBClaim: '#needs-claim-b',
	video1: '.intro-video__url',
	guidingQuestions: '.needs-questions .plan__add',
};

let current: EditorStep | null = null;
/** The last `?focus=` this screen followed: a link is followed once, then the teacher moves freely. */
let followed: string | null = null;

export function resetEditor(): void {
	current = null;
	followed = null;
}

function focusOn(selector: string): void {
	m.redraw.sync();
	const element = document.querySelector<HTMLElement>(selector);
	if (!element) return;
	element.focus({ preventScroll: true });
	const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
	element.scrollIntoView({ block: 'center', behavior: reduce ? 'auto' : 'smooth' });
}

/** The address follows the step, so a reload or a shared link opens the same one. */
function keepInAddress(step: EditorStep): void {
	const game = getGame();
	if (!game) return;
	const path = `${gamePathOf(game.planId, game.gameId)}?focus=${step}`;
	window.history.replaceState(window.history.state, '', path);
}

/** The step's question is read out, and the keyboard goes on from there. */
export function goToStep(step: EditorStep): void {
	current = step;
	keepInAddress(step);
	m.redraw.sync();
	document.getElementById(STEP_TITLE_ID)?.focus({ preventScroll: true });
	window.scrollTo({ top: 0 });
}

export function goToTarget({ step, field }: EditorTarget): void {
	if (!field) {
		goToStep(step);

		return;
	}
	current = step;
	keepInAddress(step);
	m.redraw.sync();
	if (field === 'video1') addVideoRow(1);
	focusOn(FIELD_OF_GAP[field] ?? `#${STEP_TITLE_ID}`);
}

/** The step to draw now. The first drawing picks it: from the link, else the first thing left to do. */
export function stepShown(gaps: readonly ReadinessGapKey[]): EditorStep {
	const focus = m.route.param('focus') ?? '';
	if (focus !== followed) {
		followed = focus;
		const target = targetOf(focus);
		if (target) {
			current = target.step;
			if (target.field) window.setTimeout(() => goToTarget(target), 0);
		}
	}
	current ??= firstStep(gaps);

	return current;
}
