import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { initializeAppCheck } = vi.hoisted(() => ({ initializeAppCheck: vi.fn(() => ({})) }));
vi.mock('firebase/app-check', () => ({
	getToken: vi.fn(() => Promise.resolve({ token: 'real' })),
	initializeAppCheck,
	ReCaptchaV3Provider: class {
		getToken = vi.fn();
	},
}));
vi.mock('@freedi/shared-utils', () => ({ logError: vi.fn() }));
vi.mock('@/lib/sentry', () => ({ captureEntryTrace: vi.fn() }));

describe('App Check on a page', () => {
	beforeEach(() => {
		vi.resetModules();
		vi.useFakeTimers();
		initializeAppCheck.mockClear();
	});
	afterEach(() => {
		vi.useRealTimers();
		vi.unstubAllGlobals();
	});

	async function openPage(pathname: string) {
		vi.stubGlobal('window', {
			location: { hostname: 'join-class.wizcol.com', pathname },
			setTimeout: (fn: () => void, ms: number) => setTimeout(fn, ms),
		});
		const appCheck = await import('../appCheck');
		const trace = await import('../entryTrace');
		appCheck.initializeClassAppCheck({} as never);

		return { ...appCheck, ...trace };
	}

	it('starts for a student only a while after the entry ended', async () => {
		const page = await openPage('/m/lesson');
		page.beginEntry('link');
		page.startAppCheckAfterEntry();
		await vi.advanceTimersByTimeAsync(page.APP_CHECK_AFTER_ENTRY_MS * 2);
		expect(initializeAppCheck).not.toHaveBeenCalled();

		page.cancelEntry();
		await vi.advanceTimersByTimeAsync(page.APP_CHECK_AFTER_ENTRY_MS - 1);
		expect(initializeAppCheck).not.toHaveBeenCalled();
		await vi.advanceTimersByTimeAsync(1);
		expect(initializeAppCheck).toHaveBeenCalledTimes(1);
	});

	it('starts at once for a teacher', async () => {
		await openPage('/t/lesson');
		expect(initializeAppCheck).toHaveBeenCalledTimes(1);
	});
});
