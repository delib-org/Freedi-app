// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const trace = vi.hoisted(() => ({
	reached: new Set<string>(),
	endListeners: [] as Array<() => void>,
	failEntry: vi.fn(),
}));
const reload = vi.hoisted(() => vi.fn());

vi.mock('@/lib/reloadPage', () => ({ reloadPage: reload }));
vi.mock('mithril', () => ({ default: { redraw: vi.fn() } }));
vi.mock('@/lib/entryTrace', () => ({
	failEntry: trace.failEntry,
	hasEntryStage: (stage: string) => trace.reached.has(stage),
	onEntryEnd: (listener: () => void) => trace.endListeners.push(listener),
}));

import {
	currentEntryProgress,
	entryProgressOf,
	GIVE_UP_AFTER_MS,
	RETRY_AFTER_MS,
	RETURN_GRACE_MS,
	restartEntryProgress,
	retryEntry,
	setEntryHandlers,
	SLOW_AFTER_MS,
	startEntryProgress,
	stopEntryProgress,
} from '../entryProgress';

function showPage(state: DocumentVisibilityState): void {
	vi.spyOn(document, 'visibilityState', 'get').mockReturnValue(state);
	document.dispatchEvent(new Event('visibilitychange'));
}

const none = (): boolean => false;

describe('what the loading screen says', () => {
	it('names the stage from what the entry has reached', () => {
		expect(entryProgressOf(0, none).word).toBe('connecting');
		expect(entryProgressOf(0, (s) => s === 'signedIn').word).toBe('entering');
		expect(entryProgressOf(0, () => true).word).toBe('preparing');
	});

	it('says nothing about the network before 15 s, and offers a retry only from 40 s', () => {
		expect(entryProgressOf(SLOW_AFTER_MS - 1, none)).toMatchObject({
			slow: false,
			canRetry: false,
		});
		expect(entryProgressOf(SLOW_AFTER_MS, none)).toMatchObject({ slow: true, canRetry: false });
		expect(entryProgressOf(RETRY_AFTER_MS - 1, none).canRetry).toBe(false);
		expect(entryProgressOf(RETRY_AFTER_MS, none)).toMatchObject({ slow: true, canRetry: true });
	});

	it('gives up before the old 70 s function timeout', () => {
		expect(GIVE_UP_AFTER_MS).toBeLessThan(70_000);
		expect(GIVE_UP_AFTER_MS).toBeGreaterThan(RETRY_AFTER_MS);
	});
});

describe('the entry clock', () => {
	beforeEach(() => {
		vi.useFakeTimers();
		trace.reached.clear();
		trace.endListeners.length = 0;
		trace.failEntry.mockClear();
	});

	afterEach(() => {
		stopEntryProgress();
		vi.restoreAllMocks();
		vi.useRealTimers();
	});

	it('is off until an entry starts', () => {
		expect(currentEntryProgress()).toBeNull();
	});

	it('shows the slow line and the retry on time', () => {
		startEntryProgress();
		expect(currentEntryProgress()).toMatchObject({ slow: false, canRetry: false });

		vi.advanceTimersByTime(SLOW_AFTER_MS);
		expect(currentEntryProgress()).toMatchObject({ slow: true, canRetry: false });

		vi.advanceTimersByTime(RETRY_AFTER_MS - SLOW_AFTER_MS);
		expect(currentEntryProgress()).toMatchObject({ slow: true, canRetry: true });
	});

	it('gives up once: a timeout in the trace, then the screen that waits shows its failure', () => {
		const giveUp = vi.fn();
		setEntryHandlers({ giveUp });
		startEntryProgress();

		vi.advanceTimersByTime(GIVE_UP_AFTER_MS - 1);
		expect(giveUp).not.toHaveBeenCalled();
		vi.advanceTimersByTime(1);

		expect(trace.failEntry).toHaveBeenCalledWith('timeout');
		expect(giveUp).toHaveBeenCalledTimes(1);
		expect(currentEntryProgress()).toBeNull();
		vi.advanceTimersByTime(GIVE_UP_AFTER_MS);
		expect(giveUp).toHaveBeenCalledTimes(1);
	});

	// FREEDI-APP-46: a hidden page draws nothing, and the student came back to "could not load".
	it('does not give up while the page is hidden, and gives it a moment to draw on return', () => {
		const giveUp = vi.fn();
		setEntryHandlers({ giveUp });
		startEntryProgress();
		showPage('hidden');
		vi.advanceTimersByTime(GIVE_UP_AFTER_MS * 3);
		expect(giveUp).not.toHaveBeenCalled();

		showPage('visible');
		vi.advanceTimersByTime(RETURN_GRACE_MS - 1);
		expect(giveUp).not.toHaveBeenCalled();
		vi.advanceTimersByTime(1);
		expect(trace.failEntry).toHaveBeenCalledWith('timeout');
		expect(giveUp).toHaveBeenCalledTimes(1);
	});

	it('an entry that draws when the student returns is not given up', () => {
		startEntryProgress();
		showPage('hidden');
		vi.advanceTimersByTime(GIVE_UP_AFTER_MS);
		showPage('visible');
		for (const listener of trace.endListeners) listener();
		vi.advanceTimersByTime(GIVE_UP_AFTER_MS);

		expect(trace.failEntry).not.toHaveBeenCalled();
	});

	it('does not give up an entry that ended', () => {
		const giveUp = vi.fn();
		setEntryHandlers({ giveUp });
		startEntryProgress();
		for (const listener of trace.endListeners) listener();

		vi.advanceTimersByTime(GIVE_UP_AFTER_MS * 2);

		expect(giveUp).not.toHaveBeenCalled();
		expect(trace.failEntry).not.toHaveBeenCalled();
	});

	it('a second start while it runs does not move the clock', () => {
		startEntryProgress();
		vi.advanceTimersByTime(SLOW_AFTER_MS);
		startEntryProgress();

		expect(currentEntryProgress()?.slow).toBe(true);
	});

	it('a restart starts the clock over', () => {
		startEntryProgress();
		vi.advanceTimersByTime(RETRY_AFTER_MS);
		restartEntryProgress();

		expect(currentEntryProgress()).toMatchObject({ slow: false, canRetry: false });
		vi.advanceTimersByTime(GIVE_UP_AFTER_MS - 1);
		expect(trace.failEntry).not.toHaveBeenCalled();
	});

	it("retry runs the waiting screen's own retry, and releasing it takes it away", () => {
		const retry = vi.fn();
		const release = setEntryHandlers({ retry });
		retryEntry();
		expect(retry).toHaveBeenCalledTimes(1);

		release();
		retryEntry();

		expect(retry).toHaveBeenCalledTimes(1);
		expect(reload).toHaveBeenCalledTimes(1);
	});
});
