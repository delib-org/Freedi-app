import m from 'mithril';
import { groupsAreClosed, opensGroups } from '@freedi/shared-types';
import type { ClassNeedsGame } from '@freedi/shared-types';
import { t } from '@/lib/i18n';
import { stepNameKey, stepSeconds } from '@/lib/needs/gameState';
import { backNoteKey, bodyKey } from '@/lib/needs/teacherMoves';
import { icon } from '../ConsoleIcon';
import { goToStep, isMoving } from './gameActions';

/**
 * The card a step circle opens (IA: the step popup): what the step is, how long it takes, and
 * one button that takes the class there. It is the confirm of a back move, so it says what is
 * kept. Escape, "close" and a press anywhere else close it; the focus goes back to the circle.
 */

const SECONDS_PER_MINUTE = 60;

let openIndex: number | null = null;

export const peekedStep = (): number | null => openIndex;
export const circleId = (index: number): string => `needs-step-${index}`;

export function openPeek(index: number): void {
	openIndex = index;
}

export function closePeek(returnFocus = false): void {
	const index = openIndex;
	openIndex = null;
	if (returnFocus && index !== null) document.getElementById(circleId(index))?.focus();
}

/** The class moved: the card goes. Focus that was in it, or on the press that moved the class, returns. */
export function closePeekOnMove(): void {
	closePeek(isMoving() || Boolean(document.activeElement?.closest('.needs-peek')));
}

export function togglePeek(index: number): void {
	openIndex = openIndex === index ? null : index;
}

export interface StepPeekAttrs {
	game: ClassNeedsGame;
	index: number;
	/** The game is paused or over: the card explains, and moves nobody. */
	held: boolean;
}

interface StepPeekState {
	stop?: () => void;
}

/** A press outside the card and the circles closes it. */
function closeOnOutsidePress(): () => void {
	const onPress = (event: Event): void => {
		const target = event.target as Element | null;
		if (target?.closest('.needs-peek, .needs-steps, [data-opens-peek]')) return;
		closePeek();
		m.redraw();
	};
	const onKey = (event: KeyboardEvent): void => {
		if (event.key !== 'Escape') return;
		closePeek(true);
		m.redraw();
	};
	document.addEventListener('pointerdown', onPress);
	document.addEventListener('keydown', onKey);

	return () => {
		document.removeEventListener('pointerdown', onPress);
		document.removeEventListener('keydown', onKey);
	};
}

function meta(game: ClassNeedsGame, index: number): string {
	const place = t('lesson.step_of', { n: index + 1, total: game.plan.steps.length });
	const seconds = stepSeconds(game.plan.steps[index]);
	if (seconds === 0) return place;
	const minutes = Math.max(1, Math.round(seconds / SECONDS_PER_MINUTE));

	return `${place} · ${t('needs.peek.minutes', { n: minutes })}`;
}

async function go(game: ClassNeedsGame, index: number): Promise<void> {
	if (await goToStep(game, index)) closePeek(true);
	m.redraw();
}

export const StepPeek: m.Component<StepPeekAttrs, StepPeekState> = {
	oncreate(vnode) {
		vnode.state.stop = closeOnOutsidePress();
		(vnode.dom as HTMLElement).querySelector<HTMLElement>('.needs-peek__title')?.focus();
	},
	onremove(vnode) {
		vnode.state.stop?.();
	},
	view({ attrs }) {
		const { game, index, held } = attrs;
		const step = game.plan.steps[index];
		const here = index === game.stepIndex;
		const studentsOpen = opensGroups(game.plan);
		const body = bodyKey(step.key, studentsOpen, game);

		return m(
			'section.needs-peek',
			{ role: 'dialog', 'aria-labelledby': 'needs-peek-title', 'data-testid': 'needs-peek' },
			[
				m('p.needs-peek__meta', meta(game, index)),
				m('h2.needs-peek__title#needs-peek-title', { tabindex: -1 }, t(stepNameKey(step.key))),
				body ? m('p.needs-peek__body', t(body)) : null,
				index < game.stepIndex
					? m(
							'p.needs-peek__note',
							t(backNoteKey(step.key, studentsOpen && !groupsAreClosed(game), game)),
						)
					: null,
				m('.needs-peek__actions', [
					here
						? m('p.needs-peek__here', [icon('check'), m('span', t('needs.peek.here'))])
						: m(
								'button.needs-button.needs-button--primary',
								{
									type: 'button',
									'data-testid': 'needs-peek-go',
									disabled: held || isMoving(),
									onclick: () => void go(game, index),
								},
								t('needs.peek.go'),
							),
					m(
						'button.needs-button',
						{ type: 'button', onclick: () => closePeek(true) },
						t('needs.peek.close'),
					),
				]),
			],
		);
	},
};
