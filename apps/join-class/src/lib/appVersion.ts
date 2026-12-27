import m from 'mithril';
import { afterLoad } from '@/lib/deferWork';
import { onEntryEnd } from '@/lib/entryTrace';
import { reloadPage } from '@/lib/reloadPage';
import { captureException } from '@/lib/sentry';

/**
 * Which release this screen runs, and whether a newer one is out (docs/ia/join-class-app-version.md).
 * A screen that stays open never learned of a release. Now it reads `/version.json`: when the entry
 * ends, when the app comes back to the front, and every few minutes. Nothing reloads by itself, so
 * nobody loses what they are writing: the screens show a line with a button (UpdateLine).
 */

/* global __CLASS_VERSION__ */
export const APP_VERSION: string = __CLASS_VERSION__;

const VERSION_URL = '/version.json';
const CHECK_EVERY_MS = 10 * 60_000;
/** Going in and out of the app does not ask again and again. */
const MIN_BETWEEN_CHECKS_MS = 60_000;
const UNREGISTER_LIMIT_MS = 3_000;

export type RefreshState = 'idle' | 'refreshing' | 'offline';

export const appVersionState: { outdated: boolean; refresh: RefreshState } = {
	outdated: false,
	refresh: 'idle',
};

let checkedAt: number | null = null;

/** The release that is out now; null when it cannot be read (no network, a development server). */
async function readReleased(): Promise<string | null> {
	try {
		const response = await fetch(VERSION_URL, { cache: 'no-store' });
		if (!response.ok) return null;
		const body: unknown = await response.json();
		const version = (body as { version?: unknown } | null)?.version;

		return typeof version === 'string' && version !== '' ? version : null;
	} catch {
		// No network, or a page instead of the file: it is asked again later.
		return null;
	}
}

/** `now`: a screen's file is missing, so the answer is wanted even if it was asked a moment ago. */
export async function checkAppVersion({ now: askNow = false } = {}): Promise<void> {
	const now = Date.now();
	if (appVersionState.outdated || document.visibilityState === 'hidden') return;
	if (!askNow && checkedAt !== null && now - checkedAt < MIN_BETWEEN_CHECKS_MS) return;
	checkedAt = now;
	const released = await readReleased();
	if (released === null || released === APP_VERSION) return;
	appVersionState.outdated = true;
	m.redraw();
}

/** Never during a student's entry: a weak school network carries the lesson first. */
export function watchAppVersion(): void {
	const check = (): void => void checkAppVersion();
	onEntryEnd(() => {
		afterLoad(check);
		window.setInterval(check, CHECK_EVERY_MS);
		document.addEventListener('visibilitychange', check);
	});
}

/** The app's own worker answers a reload with the old page, so it leaves first; the new page brings its own. */
async function dropWorker(): Promise<void> {
	if (!('serviceWorker' in navigator)) return;
	const registrations = await navigator.serviceWorker.getRegistrations();
	const own = registrations.filter(({ scope }) => new URL(scope).pathname === '/');
	await Promise.all(own.map((registration) => registration.unregister()));
}

export async function refreshApp(): Promise<void> {
	if (appVersionState.refresh === 'refreshing') return;
	appVersionState.refresh = 'refreshing';
	// With no network a reload would leave an empty page: stay, and say why.
	if ((await readReleased()) === null) {
		appVersionState.refresh = 'offline';
		m.redraw();

		return;
	}
	try {
		const limit = new Promise<void>((done) => window.setTimeout(done, UNREGISTER_LIMIT_MS));
		await Promise.race([dropWorker(), limit]);
	} catch (error) {
		captureException(error, { operation: 'appVersion.dropWorker' });
	}
	reloadPage();
}
