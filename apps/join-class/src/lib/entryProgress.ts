/**
 * What a waiting student is told, and when the wait ends (S6).
 *
 * The entry has one clock, started with the entry (lib/entryTrace.ts) and not restarted by a
 * change of screen: the code screen hands over to the lesson screen and the 55 seconds go on.
 *
 *   from the start   the stage in words: connecting, entering the game, getting the game ready
 *   15 s             "the network is slow, one more moment"
 *   40 s             a "try again" button
 *   55 s             the entry is given up: it is recorded as a timeout, and the screen that is
 *                    waiting (code or lesson) shows its own failure with its own way back
 *
 * A hidden page draws nothing, so an entry whose student looked away is never given up behind
 * their back: the page gets a moment to draw after they return, and only then is it given up.
 *
 * Retry restarts for real: the screen that registered it abandons its attempt (a late answer from
 * it changes nothing) and starts a new one, and the clock starts over.
 */
import m from 'mithril';
import { failEntry, hasEntryStage, onEntryEnd } from '@/lib/entryTrace';
import { reloadPage } from '@/lib/reloadPage';

export const SLOW_AFTER_MS = 15_000;
export const RETRY_AFTER_MS = 40_000;
export const GIVE_UP_AFTER_MS = 55_000;
/** What a page that was hidden when its time ran out gets to draw, once it is seen again. */
export const RETURN_GRACE_MS = 10_000;

export type EntryWord = 'connecting' | 'entering' | 'preparing';

export interface EntryProgressView {
	word: EntryWord;
	slow: boolean;
	canRetry: boolean;
}

/** The three words, from what the entry has reached. Pure: the whole story of the loading screen. */
export function entryProgressOf(
	elapsedMs: number,
	reached: (stage: 'signedIn' | 'lessonRead') => boolean,
): EntryProgressView {
	let word: EntryWord = 'connecting';
	if (reached('lessonRead')) word = 'preparing';
	else if (reached('signedIn')) word = 'entering';

	return { word, slow: elapsedMs >= SLOW_AFTER_MS, canRetry: elapsedMs >= RETRY_AFTER_MS };
}

export interface EntryHandlers {
	/** Abandon the attempt in flight and start another. */
	retry?: () => void;
	/** The entry was given up: show the failure. */
	giveUp?: () => void;
}

let startedAt: number | null = null;
let timers: number[] = [];
let handlers: EntryHandlers = {};

function clearTimers(): void {
	for (const timer of timers) window.clearTimeout(timer);
	timers = [];
	document.removeEventListener('visibilitychange', onReturn);
}

/** The view of the loading screen right now, or null when no entry is waiting. */
export function currentEntryProgress(): EntryProgressView | null {
	if (startedAt === null) return null;

	return entryProgressOf(Date.now() - startedAt, hasEntryStage);
}

export function stopEntryProgress(): void {
	startedAt = null;
	clearTimers();
	m.redraw();
}

function onReturn(): void {
	if (document.visibilityState === 'hidden') return;
	document.removeEventListener('visibilitychange', onReturn);
	timers.push(window.setTimeout(giveUp, RETURN_GRACE_MS));
}

function giveUp(): void {
	if (document.visibilityState === 'hidden') {
		document.addEventListener('visibilitychange', onReturn);

		return;
	}
	const { giveUp: onGiveUp } = handlers;
	failEntry('timeout');
	stopEntryProgress();
	onGiveUp?.();
}

/** Start the clock of an entry. A second call while it runs is ignored. */
export function startEntryProgress(): void {
	if (startedAt !== null) return;
	startedAt = Date.now();
	timers = [SLOW_AFTER_MS, RETRY_AFTER_MS].map((after) => window.setTimeout(m.redraw, after));
	timers.push(window.setTimeout(giveUp, GIVE_UP_AFTER_MS));
	// however the entry ends (a screen, a failure, a cancel), the clock ends with it
	onEntryEnd(stopEntryProgress);
}

/** Retry from the button while the entry is still running: the clock starts over, the trace goes on. */
export function restartEntryProgress(): void {
	startedAt = null;
	clearTimers();
	startEntryProgress();
}

/**
 * The screen that is waiting says how to try again and what to show when time is up.
 * Returns the function that takes them back, for the screen's `onremove`.
 */
export function setEntryHandlers(next: EntryHandlers): () => void {
	handlers = next;

	return () => {
		if (handlers === next) handlers = {};
	};
}

/** The "try again" button: the waiting screen's own retry, or a plain reload when there is none. */
export function retryEntry(): void {
	const { retry } = handlers;
	if (retry) retry();
	else reloadPage();
}
