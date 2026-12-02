/** Wires the turn, the clock, the gong, the wake lock and the screen together. */

import { isLastStretch } from './logic/clock';
import { clampTurnLength, stepTurnLength } from './logic/turnLength';
import { pause, remainingMs, reset, resume, setTurn, start, tick, type Turn } from './logic/turn';
import { dirFor, pickLang, stringsFor, type Lang } from './lib/i18n';
import {
	defaultStorage, loadSavedLang, loadTurnSeconds, loadVolume, saveLang, saveTurnSeconds, saveVolume,
} from './lib/prefs';
import { playGong, unlockGong } from './lib/gong';
import { isWakeLockSupported, keepScreenOn, letScreenSleep } from './lib/wakeLock';
import { createScreen } from './view/screen';
import { createSettingsDialog } from './view/settingsDialog';

const SECOND_MS = 1000;
/** A backstop for when animation frames stop (a hidden page) so the gong still fires. */
const BACKSTOP_MS = 250;

export function mountApp(host: HTMLElement): void {
	const storage = defaultStorage();
	const query = new URLSearchParams(window.location.search).get('lang');

	let lang: Lang = pickLang(query, loadSavedLang(storage), navigator.languages ?? [navigator.language]);
	let volume = loadVolume(storage);
	let turn: Turn = setTurn(loadTurnSeconds(storage) * SECOND_MS);
	let frame = 0;
	let backstop: number | undefined;

	const applyLang = (): void => {
		document.documentElement.lang = lang;
		document.documentElement.dir = dirFor(lang);
		document.title = stringsFor(lang).appName;
	};

	const render = (): void => {
		const now = Date.now();
		const left = remainingMs(turn, now);

		screen.render({
			phase: turn.phase,
			turnMs: turn.turnMs,
			remainingMs: left,
			lastStretch: (turn.phase === 'running' || turn.phase === 'paused') && isLastStretch(left, turn.turnMs),
			showSleepHint: !isWakeLockSupported(),
			strings: stringsFor(lang),
		});
	};

	const stopLoop = (): void => {
		cancelAnimationFrame(frame);
		window.clearInterval(backstop);
		backstop = undefined;
	};

	const advance = (): void => {
		const next = tick(turn, Date.now());
		const justEnded = turn.phase === 'running' && next.phase === 'timeUp';

		turn = next;
		if (justEnded) {
			stopLoop();
			letScreenSleep();
			playGong(volume);
			navigator.vibrate?.([120, 80, 120]);
		}
		render();
	};

	const loop = (): void => {
		advance();
		if (turn.phase === 'running') frame = requestAnimationFrame(loop);
	};

	const startLoop = (): void => {
		stopLoop();
		frame = requestAnimationFrame(loop);
		backstop = window.setInterval(advance, BACKSTOP_MS);
	};

	const setLength = (seconds: number): void => {
		const clamped = clampTurnLength(seconds);

		turn = setTurn(clamped * SECOND_MS);
		saveTurnSeconds(storage, clamped);
		render();
	};

	const beginTurn = (): void => {
		unlockGong();
		keepScreenOn();
		turn = start(turn, Date.now());
		startLoop();
		render();
	};

	const togglePause = (): void => {
		const now = Date.now();

		if (turn.phase === 'running') {
			turn = pause(turn, now);
			stopLoop();
			letScreenSleep();
		} else if (turn.phase === 'paused') {
			turn = resume(turn, now);
			keepScreenOn();
			startLoop();
		}
		render();
	};

	const backToSet = (): void => {
		stopLoop();
		letScreenSleep();
		turn = reset(turn);
		render();
	};

	const settings = createSettingsDialog({
		onVolumeChange(next) {
			volume = next;
			saveVolume(storage, next);
		},
		onVolumeCommit(next) {
			volume = next;
			unlockGong();
			playGong(next);
		},
		onLangChange(next) {
			lang = next;
			saveLang(storage, next);
			applyLang();
			settings.render(stringsFor(lang), lang, volume);
			render();
		},
	});

	const screen = createScreen({
		onStep: (direction) => setLength(stepTurnLength(turn.turnMs / SECOND_MS, direction)),
		onPreset: setLength,
		onStart: beginTurn,
		onTogglePause: togglePause,
		onReset: backToSet,
		onNextTurn: beginTurn,
		onOpenSettings: () => {
			settings.render(stringsFor(lang), lang, volume);
			settings.open();
		},
	});

	// A laptop on the table: Space starts, pauses, continues and starts the next turn.
	document.addEventListener('keydown', (event) => {
		if (event.target !== document.body || settings.root.open) return;
		if (event.key === ' ' || event.key === 'Enter') {
			event.preventDefault();
			if (turn.phase === 'set' || turn.phase === 'timeUp') beginTurn();
			else togglePause();
		} else if (turn.phase === 'set' && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
			event.preventDefault();
			setLength(stepTurnLength(turn.turnMs / SECOND_MS, event.key === 'ArrowUp' ? 1 : -1));
		}
	});

	applyLang();
	host.replaceChildren(screen.root, settings.root);
	render();
}
