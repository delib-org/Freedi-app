/**
 * The one screen, in its four states (docs/ia/timer.md): Set, Running, Paused,
 * Time's up. Built once; `render` only updates text, attributes and classes,
 * so a frame costs almost nothing.
 */

import { formatClock } from '../logic/clock';
import { PRESET_SECONDS } from '../logic/turnLength';
import type { Turn } from '../logic/turn';
import type { Phase } from '../logic/phases';
import type { Strings } from '../lib/i18n';
import { ICONS, button, el, icon } from './dom';
import { createPhasePicker } from './phasePicker';
import { createBubbles } from './bubbles';

const SECOND_MS = 1000;
const LOGO_WIDTH = 480;
const LOGO_HEIGHT = 320;

export interface ScreenHandlers {
	onStep(direction: 1 | -1): void;
	onPreset(seconds: number): void;
	onStart(): void;
	onTogglePause(): void;
	onReset(): void;
	onNextTurn(): void;
	onOpenSettings(): void;
	onPickPhase(index: number): void;
	onOpenPhases(): void;
}

export interface ScreenModel {
	state: Turn['state'];
	turnMs: number;
	remainingMs: number;
	lastStretch: boolean;
	showSleepHint: boolean;
	phases: readonly Phase[] | null;
	selectedPhase: number | null;
	/** The selected phase's label, shown above the digits mid-turn. */
	phaseLabel: string | null;
	notice: string | null;
	strings: Strings;
}

export interface Screen {
	root: HTMLElement;
	render(model: ScreenModel): void;
}

/** One fixed-width slot per character, so a narrow "1" does not shift the clock. */
function clockGlyphs(clock: string): HTMLSpanElement[] {
	return [...clock].map((char) =>
		el('span', char === ':' ? 'timer__glyph timer__glyph--colon' : 'timer__glyph', char),
	);
}

function iconButton(className: string, paths: readonly string[]): HTMLButtonElement {
	const node = button(className);

	node.append(icon(paths));

	return node;
}

export function createScreen(handlers: ScreenHandlers): Screen {
	const root = el('div', 'timer');
	const aurora = el('div', 'timer__aurora');

	aurora.setAttribute('aria-hidden', 'true');

	// The last stretch is told by soap bubbles rising, not by a colour change.
	const bubbles = createBubbles();

	bubbles.canvas.hidden = true;

	const top = el('header', 'timer__top');
	const name = el('span', 'timer__name');
	const settingsBtn = iconButton('timer__icon-btn', ICONS.settings);

	settingsBtn.addEventListener('click', handlers.onOpenSettings);
	top.append(name, settingsBtn);

	const notice = el('p', 'timer__notice');

	notice.setAttribute('role', 'status');

	const phaseTag = el('p', 'timer__phase');
	const status = el('p', 'timer__status');

	status.setAttribute('aria-live', 'polite');

	const less = iconButton('timer__step', ICONS.minus);
	const more = iconButton('timer__step', ICONS.plus);
	const digits = button('timer__digits');

	digits.dir = 'ltr';
	less.addEventListener('click', () => handlers.onStep(-1));
	more.addEventListener('click', () => handlers.onStep(1));
	digits.addEventListener('click', () => {
		const state = root.dataset.state;

		if (state === 'running' || state === 'paused') handlers.onTogglePause();
	});

	const dial = el('div', 'timer__dial');

	// −/+ stay left/right of the digits in every language, like the digits themselves.
	dial.dir = 'ltr';
	dial.append(less, digits, more);

	const progress = el('div', 'timer__progress');
	const progressFill = el('span', 'timer__progress-fill');

	progress.dir = 'ltr';
	progress.setAttribute('aria-hidden', 'true');
	progress.append(progressFill);

	const presets = el('div', 'timer__presets');

	presets.setAttribute('role', 'group');
	presets.dir = 'ltr';
	const presetButtons = PRESET_SECONDS.map((seconds) => {
		const chip = button('timer__chip', formatClock(seconds * SECOND_MS));

		chip.dataset.seconds = String(seconds);
		chip.addEventListener('click', () => handlers.onPreset(seconds));
		presets.append(chip);

		return chip;
	});

	const startBtn = button('timer__primary');
	const nextBtn = button('timer__primary');
	const pauseBtn = button('timer__ghost');
	const pauseIcon = el('span', 'timer__ghost-icon');
	const pauseText = el('span', '');
	const resetBtn = button('timer__ghost');
	const resetText = el('span', '');
	const changeBtn = button('timer__link');

	pauseBtn.append(pauseIcon, pauseText);
	resetBtn.append(icon(ICONS.reset), resetText);
	startBtn.addEventListener('click', handlers.onStart);
	nextBtn.addEventListener('click', handlers.onNextTurn);
	pauseBtn.addEventListener('click', handlers.onTogglePause);
	resetBtn.addEventListener('click', handlers.onReset);
	changeBtn.addEventListener('click', handlers.onReset);

	const actions = el('div', 'timer__actions');

	actions.append(startBtn, nextBtn, pauseBtn, resetBtn, changeBtn);

	const picker = createPhasePicker(handlers.onPickPhase);
	const phasesBtn = button('timer__ghost timer__phases-door');
	const phasesText = el('span', '');

	phasesBtn.append(icon(ICONS.layers), phasesText);
	phasesBtn.addEventListener('click', handlers.onOpenPhases);

	const hint = el('p', 'timer__hint');
	const main = el('main', 'timer__main');

	main.append(
		notice,
		phaseTag,
		status,
		dial,
		progress,
		presets,
		picker.root,
		actions,
		phasesBtn,
		hint,
	);

	// The footer is not a link: a stray touch mid-turn must never leave the app.
	const footer = el('footer', 'timer__footer');
	const logo = el('img', 'timer__logo');
	const slogan = el('span', 'timer__slogan');

	logo.src = '/brand/wizcol-logo-glow.webp';
	logo.alt = 'WizCol';
	logo.width = LOGO_WIDTH;
	logo.height = LOGO_HEIGHT;
	footer.append(logo, slogan);

	root.append(aurora, bubbles.canvas, top, main, footer);

	let lastState: string | undefined;
	let shownClock = '';

	return {
		root,
		render(model) {
			const { state, strings: s } = model;
			const isSet = state === 'set';
			const isActive = state === 'running' || state === 'paused';

			root.dataset.state = state;
			root.dataset.stretch = String(model.lastStretch);
			bubbles.setVisible(model.lastStretch || state === 'timeUp');

			name.textContent = s.appName;
			settingsBtn.setAttribute('aria-label', s.settings);
			settingsBtn.hidden = !isSet;

			const statusText = {
				set: s.turnLength,
				running: s.tapToPause,
				paused: s.paused,
				timeUp: s.timeUp,
			}[state];

			if (status.textContent !== statusText) status.textContent = statusText;

			const clock = formatClock(model.remainingMs);

			if (shownClock !== clock) {
				shownClock = clock;
				digits.replaceChildren(...clockGlyphs(clock));
				// "10:00" needs a smaller size than "9:59" to fit the same width.
				digits.dataset.wide = String(clock.length > 4);
			}
			digits.setAttribute(
				'aria-label',
				isActive ? `${clock} · ${state === 'running' ? s.pause : s.resume}` : clock,
			);
			digits.tabIndex = isActive ? 0 : -1;

			less.hidden = !isSet;
			more.hidden = !isSet;
			less.setAttribute('aria-label', s.less);
			more.setAttribute('aria-label', s.more);

			const share = model.turnMs > 0 ? model.remainingMs / model.turnMs : 0;

			progressFill.style.transform = `scaleX(${share.toFixed(4)})`;

			presets.hidden = !isSet || model.phases !== null;
			picker.render(isSet ? model.phases : null, model.selectedPhase, s);
			phasesText.textContent = s.phasesAndSharing;
			phasesBtn.hidden = !isSet;
			phaseTag.textContent = model.phaseLabel ?? '';
			phaseTag.hidden = isSet || model.phaseLabel === null;
			notice.textContent = model.notice ?? '';
			notice.hidden = model.notice === null;
			presets.setAttribute('aria-label', s.turnLength);
			for (const chip of presetButtons) {
				const selected = Number(chip.dataset.seconds) * SECOND_MS === model.turnMs;

				chip.setAttribute('aria-pressed', String(selected));
			}

			startBtn.textContent = s.start;
			startBtn.hidden = !isSet;
			nextBtn.textContent = s.nextTurn;
			nextBtn.hidden = state !== 'timeUp';
			pauseBtn.hidden = !isActive;
			pauseText.textContent = state === 'paused' ? s.resume : s.pause;
			if (lastState !== state)
				pauseIcon.replaceChildren(icon(state === 'paused' ? ICONS.play : ICONS.pause));
			resetBtn.hidden = !isActive;
			resetText.textContent = s.reset;
			changeBtn.textContent = s.changeTurnLength;
			changeBtn.hidden = state !== 'timeUp';

			hint.textContent = s.screenMaySleep;
			hint.hidden = !(isSet && model.showSleepHint);

			slogan.textContent = s.slogan;

			// Keep keyboard focus on the button that now matters.
			if (lastState !== undefined && lastState !== state) {
				if (state === 'timeUp') nextBtn.focus();
				else if (state === 'set' && root.contains(document.activeElement)) startBtn.focus();
			}
			lastState = state;
		},
	};
}
