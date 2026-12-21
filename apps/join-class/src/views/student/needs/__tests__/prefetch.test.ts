import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/sentry', () => ({ captureException: vi.fn() }));
vi.mock('mithril', () => ({ default: { redraw: vi.fn() } }));

const here = vi.hoisted(() => new Set<string>());
const network = vi.hoisted(() => ({ blocked: 'write' as string | null }));
vi.mock('../registry', () => ({
	isScreenKey: () => true,
	LAZY_SCREENS: ['mixKeyInput', 'write'],
	isScreenLoaded: (type: string) => here.has(type),
	loadScreen: async (type: string) => {
		if (network.blocked === type) throw new Error('offline');
		here.add(type);
	},
}));

import { isGameLoaded, loadProgress, prefetchGame } from '../prefetch';

describe('bringing the later screens', () => {
	beforeEach(() => vi.useFakeTimers());

	it('is not ready while a step is missing, however often it tries', async () => {
		for (let run = 0; run < 2; run++) {
			const result = prefetchGame();
			await vi.runAllTimersAsync();
			expect(await result).toBe(false);
			expect(loadProgress()).toEqual({ done: 1, total: 2 });
		}
		network.blocked = null;
		const result = prefetchGame();
		await vi.runAllTimersAsync();
		expect(await result).toBe(true);
		expect(isGameLoaded()).toBe(true);
	});
});
