// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { versionOf } from '../../../vite-plugin-app-version';

const reloadPage = vi.hoisted(() => vi.fn());
vi.mock('@/lib/reloadPage', () => ({ reloadPage }));
vi.mock('@/lib/sentry', () => ({ captureException: vi.fn(), captureEntryTrace: vi.fn() }));
vi.mock('@/lib/deferWork', () => ({ afterLoad: (fn: () => void) => fn() }));

const fetchMock = vi.fn();
const released = (version: unknown): void => {
	fetchMock.mockImplementation(() => Promise.resolve(new Response(JSON.stringify({ version }))));
};

async function fresh() {
	vi.resetModules();
	const trace = await import('@/lib/entryTrace');

	return { trace, ...(await import('@/lib/appVersion')) };
}

describe('the number of a release', () => {
	it('is its date and time in Israel, in winter and in summer', () => {
		expect(versionOf(new Date('2026-12-27T12:05:00Z'))).toBe('27.12.26-14:05');
		expect(versionOf(new Date('2026-07-01T21:30:00Z'))).toBe('02.07.26-00:30');
	});
});

describe('a screen that runs an old release', () => {
	beforeEach(() => {
		reloadPage.mockClear();
		fetchMock.mockReset();
		vi.stubGlobal('fetch', fetchMock);
	});
	afterEach(() => {
		vi.useRealTimers();
		vi.unstubAllGlobals();
	});

	it('learns of a newer one, and is left alone while it is the same', async () => {
		const app = await fresh();
		released(app.APP_VERSION);
		await app.checkAppVersion();
		expect(app.appVersionState.outdated).toBe(false);

		const other = await fresh();
		released('27.12.26-14:05');
		await other.checkAppVersion();
		expect(other.appVersionState.outdated).toBe(true);
		expect(reloadPage).not.toHaveBeenCalled();
	});

	it('says nothing when the file cannot be read', async () => {
		const answers = [
			() => Promise.reject(new TypeError('offline')),
			() => Promise.resolve(new Response('<!doctype html>')),
			() => Promise.resolve(new Response('', { status: 404 })),
		];
		for (const answer of answers) {
			const app = await fresh();
			fetchMock.mockImplementation(answer);
			await app.checkAppVersion();
			expect(app.appVersionState.outdated).toBe(false);
		}
	});

	it('does not ask during an entry, and asks again while the screen stays open', async () => {
		vi.useFakeTimers();
		const app = await fresh();
		released(app.APP_VERSION);
		app.trace.beginEntry('link');
		app.watchAppVersion();
		expect(fetchMock).not.toHaveBeenCalled();

		app.trace.finishEntry();
		expect(fetchMock).toHaveBeenCalledTimes(1);
		document.dispatchEvent(new Event('visibilitychange'));
		expect(fetchMock).toHaveBeenCalledTimes(1);

		await vi.advanceTimersByTimeAsync(10 * 60_000);
		expect(fetchMock).toHaveBeenCalledTimes(2);
	});

	it('asks again at once when a file of the screen is missing', async () => {
		const app = await fresh();
		released(app.APP_VERSION);
		await app.checkAppVersion();
		released('27.12.26-14:05');
		await app.checkAppVersion();
		expect(app.appVersionState.outdated).toBe(false);
		await app.checkAppVersion({ now: true });
		expect(app.appVersionState.outdated).toBe(true);
	});

	it('refreshes past its own worker, and leaves the push worker', async () => {
		const own = { scope: 'https://class.test/', unregister: vi.fn(() => Promise.resolve(true)) };
		const push = { ...own, scope: 'https://class.test/class-push/', unregister: vi.fn() };
		vi.stubGlobal('navigator', {
			serviceWorker: { getRegistrations: () => Promise.resolve([own, push]) },
		});
		const app = await fresh();
		released('27.12.26-14:05');
		await app.refreshApp();
		expect(own.unregister).toHaveBeenCalledOnce();
		expect(push.unregister).not.toHaveBeenCalled();
		expect(reloadPage).toHaveBeenCalledOnce();
	});

	it('stays on the screen when there is no network', async () => {
		const app = await fresh();
		fetchMock.mockRejectedValue(new TypeError('offline'));
		await app.refreshApp();
		expect(reloadPage).not.toHaveBeenCalled();
		expect(app.appVersionState.refresh).toBe('offline');
	});
});
