import { registerSW } from 'virtual:pwa-register';
import { afterLoad } from '@/lib/deferWork';
import { onEntryEnd } from '@/lib/entryTrace';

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

/** A person who only sits at the front door gets the worker after this long, once no entry is on. */
export const FRONT_DOOR_WORKER_DELAY_MS = 20_000;

/**
 * Register the worker when the student entry that is on (or about to start) ends, however it ends
 * (first screen, error, timeout, not an entry after all). With no entry on, at once.
 */
export function requestServiceWorkerAfterEntry(): void {
	onEntryEnd(requestServiceWorker);
}

/**
 * The front door (`/`): nobody has started an entry yet. A typed code starts one (ClassCode asks
 * for the worker after it), and a person who just sits here gets the worker after a quiet while,
 * but never while an entry is running: the check is made when the delay is over.
 */
export function requestServiceWorkerFromFrontDoor(): void {
	window.setTimeout(requestServiceWorkerAfterEntry, FRONT_DOOR_WORKER_DELAY_MS);
}
