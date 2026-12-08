import { describe, expect, it, vi } from 'vitest';
import { lazyWithRetry, preloadLazyChunks } from '@/utils/lazyWithRetry';

describe('preloadLazyChunks', () => {
	it('fetches every lazy screen ahead of time', async () => {
		const first = vi.fn(async () => ({ default: () => null }));
		const second = vi.fn(async () => ({ default: () => null }));
		lazyWithRetry(first, 'First');
		lazyWithRetry(second, 'Second');

		await preloadLazyChunks();

		expect(first).toHaveBeenCalledTimes(1);
		expect(second).toHaveBeenCalledTimes(1);
	});

	it('does not fail when one screen cannot be fetched', async () => {
		const broken = vi.fn(async () => {
			throw new Error('Failed to fetch dynamically imported module');
		});
		lazyWithRetry(broken, 'Broken');

		await expect(preloadLazyChunks()).resolves.toBeUndefined();
		expect(broken).toHaveBeenCalled();
	});
});
