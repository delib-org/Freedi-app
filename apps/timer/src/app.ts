/** Wires the turn, the clock, the gong, the wake lock and the screen together. */

import { enteredLastStretch, isLastStretch } from './logic/clock';
import { clampTurnLength, stepTurnLength } from './logic/turnLength';
import { pause, remainingMs, reset, resume, setTurn, start, tick, type Turn } from './logic/turn';
import { phaseIndexFor, readLinkPhases, withoutPhaseParams, type Phase } from './logic/phases';
import { dirFor, pickLang, stringsFor, type Lang, type Strings } from './lib/i18n';
import {
	defaultStorage,
	loadPhases,
	loadSavedLang,
	loadTurnSeconds,
	loadVolume,
	saveLang,
	savePhases,
	saveTurnSeconds,
	saveVolume,
} from './lib/prefs';
import { playBip, playGong, unlockGong } from './lib/gong';
import { isWakeLockSupported, keepScreenOn, letScreenSleep } from './lib/wakeLock';
import { createScreen } from './view/screen';
import { createSettingsDialog } from './view/settingsDialog';
import { createPhasesSheet } from './view/phasesSheet';
import { phaseLabel } from './view/phasePicker';
import { createInstallSheet } from './view/installSheet';
import { startInstallApp } from './lib/installApp';

const SECOND_MS = 1000;
/** A backstop for when animation frames stop (a hidden page) so the gong still fires. */
const BACKSTOP_MS = 250;
const NOTICE_MS = 5000;
/** Let the first screen settle before the install sheet rises over it. */
const INSTALL_DELAY_MS = 1500;

export function mountApp(host: HTMLElement): void {
	const storage = defaultStorage();
	const params = new URLSearchParams(window.location.search);

	let lang: Lang = pickLang(
		params.get('lang'),
		loadSavedLang(storage),
		navigator.languages ?? [navigator.language],
	);
	let volume = loadVolume(storage);
	let turn: Turn = setTurn(loadTurnSeconds(storage) * SECOND_MS);
	let phases: Phase[] | null = loadPhases(storage);
	let selectedPhase: number | null = phaseIndexFor(phases, turn.turnMs / SECOND_MS);
	let notice: keyof Pick<Strings, 'phasesLoaded' | 'linkInvalid'> | null = null;
	let noticeTimer: number | undefined;
	let frame = 0;
	let backstop: number | undefined;
	let lastRemainingMs = Number.POSITIVE_INFINITY;

	// A scanned QR: its phases replace this device's, then the link is spent.
	const fromLink = readLinkPhases(params);

	if (fromLink.kind !== 'none') {
		if (fromLink.kind === 'loaded') {
			phases = fromLink.phases;
			savePhases(storage, phases);
			selectedPhase = 0;
			turn = setTurn(phases[0].seconds * SECOND_MS);
			saveTurnSeconds(storage, phases[0].seconds);
		}
		notice = fromLink.kind === 'loaded' ? 'phasesLoaded' : 'linkInvalid';
		window.history.replaceState(null, '', withoutPhaseParams(window.location.href));
	}

	const applyLang = (): void => {
		document.documentElement.lang = lang;
		document.documentElement.dir = dirFor(lang);
		document.title = stringsFor(lang).appName;
	};

	const render = (): void => {
		offerInstall();
		const now = Date.now();
		const left = remainingMs(turn, now);
		const strings = stringsFor(lang);

		screen.render({
			state: turn.state,
			turnMs: turn.turnMs,
			remainingMs: left,
			lastStretch:
				(turn.state === 'running' || turn.state === 'paused') && isLastStretch(left, turn.turnMs),
			showSleepHint: !isWakeLockSupported(),
			phases,
			selectedPhase,
			phaseLabel:
				phases && selectedPhase !== null && phases[selectedPhase]
					? phaseLabel(phases[selectedPhase], selectedPhase, strings)
					: null,
			notice: notice ? strings[notice] : null,
			strings,
		});
	};

	const stopLoop = (): void => {
		cancelAnimationFrame(frame);
		window.clearInterval(backstop);
		backstop = undefined;
	};

	const advance = (): void => {
		const now = Date.now();
		const next = tick(turn, now);
		const justEnded = turn.state === 'running' && next.state === 'timeUp';

		// The heads-up bip as the digits turn orange-red. Compared with the last
		// frame, so a pause and continue inside the stretch never bips twice.
		if (next.state === 'running') {
			const left = remainingMs(next, now);

			if (enteredLastStretch(lastRemainingMs, left, next.turnMs)) playBip(volume);
			lastRemainingMs = left;
		}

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
		if (turn.state === 'running') frame = requestAnimationFrame(loop);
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

	const clearNotice = (): void => {
		window.clearTimeout(noticeTimer);
		notice = null;
	};

	const pickPhase = (index: number): void => {
		const phase = phases?.[index];

		if (!phase) return;
		clearNotice();
		selectedPhase = index;
		setLength(phase.seconds);
	};

	/** Phases were edited: keep the selection on the same phase if it still exists. */
	const changePhases = (next: Phase[]): void => {
		phases = next.length > 0 ? next : null;
		savePhases(storage, phases);
		if (selectedPhase !== null && phases?.[selectedPhase]) {
			setLength(phases[selectedPhase].seconds);
		} else {
			selectedPhase = phaseIndexFor(phases, turn.turnMs / SECOND_MS);
			render();
		}
	};

	const beginTurn = (): void => {
		clearNotice();
		unlockGong();
		keepScreenOn();
		turn = start(turn, Date.now());
		lastRemainingMs = turn.turnMs;
		startLoop();
		render();
	};

	const togglePause = (): void => {
		const now = Date.now();

		if (turn.state === 'running') {
			turn = pause(turn, now);
			stopLoop();
			letScreenSleep();
		} else if (turn.state === 'paused') {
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
			phasesSheet.setStrings(stringsFor(lang));
			render();
		},
	});

	// First visit: offer to install, once per device, only on the Set screen with nothing else open.
	const installSheet = createInstallSheet({
		onInstall: () => void installApp.promptInstall(),
		onClosed: () => installApp.markOffered(),
	});
	let installReady = false;
	let installTimer: number | undefined;
	const installApp = startInstallApp(storage, () => offerInstall());

	function offerInstall(): void {
		const offer = installApp.offer();

		if (!installReady || offer === 'none' || installSheet.root.open) return;
		if (turn.state !== 'set' || settings.root.open || phasesSheet.root.open) return;
		window.clearTimeout(installTimer);
		installTimer = window.setTimeout(() => {
			const now = installApp.offer();

			if (now === 'none' || installSheet.root.open || turn.state !== 'set') return;
			if (settings.root.open || phasesSheet.root.open) return;
			installSheet.open(now, stringsFor(lang));
		}, INSTALL_DELAY_MS);
	}

	const phasesSheet = createPhasesSheet({
		onChange: changePhases,
		onClear: () => changePhases([]),
		currentSeconds: () => turn.turnMs / SECOND_MS,
	});
	phasesSheet.root.addEventListener('close', render);

	const screen = createScreen({
		onStep: (direction) => {
			// A custom length leaves the shared phase; one tap on the phase returns to it.
			selectedPhase = null;
			setLength(stepTurnLength(turn.turnMs / SECOND_MS, direction));
		},
		onPreset: setLength,
		onPickPhase: pickPhase,
		onOpenPhases: () => {
			clearNotice();
			phasesSheet.open(phases, stringsFor(lang));
		},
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
		if (
			event.target !== document.body ||
			settings.root.open ||
			phasesSheet.root.open ||
			installSheet.root.open
		)
			return;
		if (event.key === ' ' || event.key === 'Enter') {
			event.preventDefault();
			if (turn.state === 'set' || turn.state === 'timeUp') beginTurn();
			else togglePause();
		} else if (turn.state === 'set' && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
			event.preventDefault();
			selectedPhase = null;
			setLength(stepTurnLength(turn.turnMs / SECOND_MS, event.key === 'ArrowUp' ? 1 : -1));
		}
	});

	applyLang();
	host.replaceChildren(screen.root, settings.root, phasesSheet.root, installSheet.root);
	if (notice) {
		noticeTimer = window.setTimeout(() => {
			notice = null;
			render();
		}, NOTICE_MS);
	}
	installReady = true;
	render();
}
