/**
 * The one screen, in its four states (docs/ia/timer.md): Set, Running, Paused,
 * Time's up. Built once; `render` only updates text, attributes and classes,
 * so a frame costs almost nothing.
 */

import { formatClock } from '../logic/clock';
import { PRESET_SECONDS } from '../logic/turnLength';
import type { Turn } from '../logic/turn';
import type { Strings } from '../lib/i18n';
import { ICONS, button, el, icon } from './dom';

const SECOND_MS = 1000;
const LOGO_WIDTH = 320;
const LOGO_HEIGHT = 214;

export interface ScreenHandlers {
	onStep(direction: 1 | -1): void;
	onPreset(seconds: number): void;
	onStart(): void;
	onTogglePause(): void;
	onReset(): void;
	onNextTurn(): void;
	onOpenSettings(): void;
}

export interface ScreenModel {
	phase: Turn['phase'];
	turnMs: number;
	remainingMs: number;
	lastStretch: boolean;
	showSleepHint: boolean;
	strings: Strings;
}

export interface Screen {
	root: HTMLElement;
	render(model: ScreenModel): void;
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

	const top = el('header', 'timer__top');
	const name = el('span', 'timer__name');
	const settingsBtn = iconButton('timer__icon-btn', ICONS.settings);

	settingsBtn.addEventListener('click', handlers.onOpenSettings);
	top.append(name, settingsBtn);

	const status = el('p', 'timer__status');

	status.setAttribute('aria-live', 'polite');

	const less = iconButton('timer__step', ICONS.minus);
	const more = iconButton('timer__step', ICONS.plus);
	const digits = button('timer__digits');

	digits.dir = 'ltr';
	less.addEventListener('click', () => handlers.onStep(-1));
	more.addEventListener('click', () => handlers.onStep(1));
	digits.addEventListener('click', () => {
		const phase = root.dataset.phase;

		if (phase === 'running' || phase === 'paused') handlers.onTogglePause();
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

	const hint = el('p', 'timer__hint');
	const main = el('main', 'timer__main');

	main.append(status, dial, progress, presets, actions, hint);

	// The footer is not a link: a stray touch mid-turn must never leave the app.
	const footer = el('footer', 'timer__footer');
	const logo = el('img', 'timer__logo');
	const slogan = el('span', 'timer__slogan');

	logo.src = '/brand/wizcol-logo-dark.webp';
	logo.alt = 'WizCol';
	logo.width = LOGO_WIDTH;
	logo.height = LOGO_HEIGHT;
	footer.append(logo, slogan);

	root.append(aurora, top, main, footer);

	let lastPhase: string | undefined;

	return {
		root,
		render(model) {
			const { phase, strings: s } = model;
			const isSet = phase === 'set';
			const isActive = phase === 'running' || phase === 'paused';

			root.dataset.phase = phase;
			root.dataset.stretch = String(model.lastStretch);

			name.textContent = s.appName;
			settingsBtn.setAttribute('aria-label', s.settings);
			settingsBtn.hidden = !isSet;

			const statusText = {
				set: s.turnLength,
				running: s.tapToPause,
				paused: s.paused,
				timeUp: s.timeUp,
			}[phase];

			if (status.textContent !== statusText) status.textContent = statusText;

			const clock = formatClock(model.remainingMs);

			if (digits.textContent !== clock) {
				digits.textContent = clock;
				// "10:00" needs a smaller size than "9:59" to fit the same width.
				digits.dataset.wide = String(clock.length > 4);
			}
			digits.setAttribute('aria-label', isActive ? `${clock} · ${phase === 'running' ? s.pause : s.resume}` : clock);
			digits.tabIndex = isActive ? 0 : -1;

			less.hidden = !isSet;
			more.hidden = !isSet;
			less.setAttribute('aria-label', s.less);
			more.setAttribute('aria-label', s.more);

			const share = model.turnMs > 0 ? model.remainingMs / model.turnMs : 0;

			progressFill.style.transform = `scaleX(${share.toFixed(4)})`;

			presets.hidden = !isSet;
			presets.setAttribute('aria-label', s.turnLength);
			for (const chip of presetButtons) {
				const selected = Number(chip.dataset.seconds) * SECOND_MS === model.turnMs;

				chip.setAttribute('aria-pressed', String(selected));
			}

			startBtn.textContent = s.start;
			startBtn.hidden = !isSet;
			nextBtn.textContent = s.nextTurn;
			nextBtn.hidden = phase !== 'timeUp';
			pauseBtn.hidden = !isActive;
			pauseText.textContent = phase === 'paused' ? s.resume : s.pause;
			if (lastPhase !== phase) pauseIcon.replaceChildren(icon(phase === 'paused' ? ICONS.play : ICONS.pause));
			resetBtn.hidden = !isActive;
			resetText.textContent = s.reset;
			changeBtn.textContent = s.changeTurnLength;
			changeBtn.hidden = phase !== 'timeUp';

			hint.textContent = s.screenMaySleep;
			hint.hidden = !(isSet && model.showSleepHint);

			slogan.textContent = s.slogan;

			// Keep keyboard focus on the button that now matters.
			if (lastPhase !== undefined && lastPhase !== phase) {
				if (phase === 'timeUp') nextBtn.focus();
				else if (phase === 'set' && root.contains(document.activeElement)) startBtn.focus();
			}
			lastPhase = phase;
		},
	};
}
