import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { nudgeDelayMs, startClock, stopClock } from '@freedi/shared-types';
import type { ClassNeedsResponse } from '@freedi/shared-types';
import { createNudger } from '../nudge';
import type { NudgeGame } from '../nudge';

const PART_MS = 60_000;
const game = (seq: number, change: Partial<NudgeGame> = {}): NudgeGame => ({
	seq,
	status: 'live',
	clock: startClock(PART_MS, Date.now()),
	...change,
});

describe('createNudger', () => {
	const call = vi.fn<(seq: number) => Promise<ClassNeedsResponse>>();
	const make = (delayMs = 0, now: () => number = Date.now) => createNudger({ delayMs, now, call });

	beforeEach(() => {
		vi.useFakeTimers();
		call.mockReset().mockResolvedValue({ ok: true, seq: 2 });
	});
	afterEach(() => {
		vi.useRealTimers();
	});

	it('asks once the time and this device’s own wait are over', async () => {
		make(700).watch(game(1));
		await vi.advanceTimersByTimeAsync(PART_MS + 699);
		expect(call).not.toHaveBeenCalled();
		await vi.advanceTimersByTimeAsync(1);
		expect(call).toHaveBeenCalledExactlyOnceWith(1);
	});

	it('never asks when the class already moved', async () => {
		const nudger = make(700);
		nudger.watch(game(1));
		await vi.advanceTimersByTimeAsync(PART_MS);
		nudger.watch(game(2));
		await vi.advanceTimersByTimeAsync(5_000);
		expect(call).not.toHaveBeenCalled();
	});

	it('asks again, less and less often, until the class moves', async () => {
		call.mockRejectedValue(new Error('offline'));
		const nudger = make();
		nudger.watch(game(1));
		await vi.advanceTimersByTimeAsync(PART_MS);
		await vi.advanceTimersByTimeAsync(2_000 + 4_000);
		expect(call).toHaveBeenCalledTimes(3);
		nudger.watch(game(2, { status: 'ended' }));
		await vi.advanceTimersByTimeAsync(60_000);
		expect(call).toHaveBeenCalledTimes(3);
	});

	it('is silent while the clock stands or the game is paused, and after stop', async () => {
		const nudger = make();
		nudger.watch(game(1, { clock: stopClock(startClock(PART_MS, Date.now()), Date.now()) }));
		await vi.advanceTimersByTimeAsync(PART_MS * 2);
		nudger.watch(game(2, { status: 'paused' }));
		await vi.advanceTimersByTimeAsync(PART_MS * 2);
		nudger.watch(game(3));
		nudger.stop();
		await vi.advanceTimersByTimeAsync(PART_MS * 2);
		expect(call).not.toHaveBeenCalled();
	});

	it('looks at the server clock again when it fires', async () => {
		let offset = 0;
		make(0, () => Date.now() + offset).watch(game(1));
		offset = -10_000;
		await vi.advanceTimersByTimeAsync(PART_MS + 9_999);
		expect(call).not.toHaveBeenCalled();
		await vi.advanceTimersByTimeAsync(1);
		expect(call).toHaveBeenCalledOnce();
	});

	it('thirty phones do not ask at the same moment', () => {
		const delays = Array.from({ length: 30 }, (_, i) => nudgeDelayMs(`student-${i}-uid`));
		expect(new Set(delays).size).toBeGreaterThan(20);
		expect(Math.min(...delays)).toBeGreaterThanOrEqual(400);
		expect(Math.max(...delays)).toBeLessThan(2_400);
	});
});
