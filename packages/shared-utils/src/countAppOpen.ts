import { isLocalRuntime } from './isLocalRuntime';

/** Apps that save nothing themselves; the server counts how often they are opened. */
export type CountedApp = 'timer' | 'qr';

export const APP_OPEN_URL = 'https://me-west1-wizcol-app.cloudfunctions.net/countAppOpen';

/**
 * Says "this app was opened", and nothing else: the body is the app's name,
 * with no account, device or page. Never throws and never delays the app; an
 * offline opening is simply not counted.
 */
export function countAppOpen(app: CountedApp): void {
	if (isLocalRuntime()) return;
	try {
		// Plain text, so the browser asks no permission first and sends no cookie of ours.
		void fetch(APP_OPEN_URL, {
			method: 'POST',
			mode: 'no-cors',
			credentials: 'omit',
			referrerPolicy: 'no-referrer',
			keepalive: true,
			body: app,
		}).catch(() => undefined);
	} catch {
		// An old browser without fetch: the app matters, the count does not.
	}
}
