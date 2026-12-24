import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createLatestSaver } from '../latestSaver';
import type { SaveStatus } from '../latestSaver';

const PAUSE = 300;

describe('createLatestSaver', () => {
	const save = vi.fn<(value: number) => Promise<void>>();
	let seen: SaveStatus[] = [];
	const make = () =>
		createLatestSaver<number>({ save, pauseMs: PAUSE, onStatus: (s) => seen.push(s) });

	beforeEach(() => {
		vi.useFakeTimers();
		save.mockReset().mockResolvedValue();
		seen = [];
	});
	afterEach(() => {
		vi.useRealTimers();
	});

	it('writes only the last of a run of changes', async () => {
		const saver = make();
		[10, 20, 30].forEach(saver.change);
		await vi.advanceTimersByTimeAsync(PAUSE);
		expect(save).toHaveBeenCalledExactlyOnceWith(30);
		expect(seen[seen.length - 1]).toBe('saved');
	});

	it('a change during a write is written after it, never before', async () => {
		let finish = (): void => undefined;
		save.mockImplementationOnce(() => new Promise<void>((done) => (finish = done)));
		const saver = make();
		saver.change(1);
		saver.flush();
		saver.change(2);
		await vi.advanceTimersByTimeAsync(PAUSE);
		expect(save).toHaveBeenCalledTimes(1);
		finish();
		await vi.advanceTimersByTimeAsync(0);
		expect(save.mock.calls).toEqual([[1], [2]]);
		expect(seen[seen.length - 1]).toBe('saved');
	});

	it('tries again by itself and keeps the value', async () => {
		save.mockRejectedValueOnce(new Error('offline'));
		const saver = make();
		saver.change(7);
		await vi.advanceTimersByTimeAsync(PAUSE);
		expect(seen[seen.length - 1]).toBe('retrying');
		await vi.advanceTimersByTimeAsync(2_000);
		expect(save.mock.calls).toEqual([[7], [7]]);
		expect(seen[seen.length - 1]).toBe('saved');
	});

	it('leaving the screen writes what waits, once, and says nothing more', async () => {
		save.mockRejectedValue(new Error('locked'));
		const saver = make();
		saver.change(5);
		saver.close();
		await vi.advanceTimersByTimeAsync(120_000);
		expect(save).toHaveBeenCalledExactlyOnceWith(5);
		expect(seen).toEqual(['idle']);
	});
});
