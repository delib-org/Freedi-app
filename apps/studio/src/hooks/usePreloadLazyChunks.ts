import { useEffect } from 'react';
import { preloadLazyChunks } from '@/utils/lazyWithRetry';

/** Wait this long after sign-in, so the first screen gets the network first. */
export const PRELOAD_DELAY_MS = 3000;

/**
 * Once someone is signed in, fetches every lazy screen in the background, so
 * a deploy made while they work never forces a reload when they open one.
 */
export function usePreloadLazyChunks(enabled: boolean): void {
	useEffect(() => {
		if (!enabled) return;
		const timer = setTimeout(() => {
			void preloadLazyChunks();
		}, PRELOAD_DELAY_MS);

		return () => clearTimeout(timer);
	}, [enabled]);
}
