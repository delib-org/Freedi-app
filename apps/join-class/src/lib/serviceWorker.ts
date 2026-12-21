import { registerSW } from 'virtual:pwa-register';
import { afterLoad } from '@/lib/deferWork';

/**
 * The service worker is registered on purpose late, and not at all for a student who is still
 * getting in (S3).
 *
 * Installing the worker starts the whole precache in one burst. A student phone on a school network
 * has to spend those seconds on the lesson, so on a student entry route the worker is registered
 * only once the entry has ended (`lib/entryTrace.ts`); teacher, login and every other route
 * register it at the first idle moment after the page loaded, as before. Calling this more than
 * once registers once.
 */

let requested = false;

export function requestServiceWorker(): void {
	if (requested) return;
	requested = true;
	// `registerSW` is called by hand (not injected) so that a rejection has a handler: crawlers,
	// private-mode browsers and sandboxed contexts reject `register()`.
	afterLoad(() => {
		registerSW({
			immediate: true,
			onRegisterError(error: unknown) {
				if (import.meta.env.DEV) {
					console.info('Service worker registration skipped:', error);
				}
			},
		});
	});
}
