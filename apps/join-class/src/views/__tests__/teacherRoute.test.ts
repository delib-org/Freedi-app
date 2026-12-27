// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import m from 'mithril';

const mocks = vi.hoisted(() => ({ signedIn: true, capture: vi.fn() }));
vi.mock('@/lib/i18n', () => ({
	t: (key: string) => key,
	loadTeacherWords: () => Promise.resolve(),
}));
vi.mock('@/lib/user', () => ({
	waitForAuthReady: () => Promise.resolve(),
	isGoogleSignedIn: () => mocks.signedIn,
}));
vi.mock('@/lib/sentry', () => ({ captureException: mocks.capture }));
vi.mock('@/lib/firebase', () => ({ warmGooglePopup: vi.fn() }));
vi.mock('@/lib/serviceWorker', () => ({ requestServiceWorker: vi.fn() }));
vi.mock('@/lib/appVersion', () => ({ appVersionState: {}, checkAppVersion: vi.fn() }));

import { ScreenUnavailable } from '../ScreenUnavailable';
import { teacherRoute } from '../teacherRoute';

const HOME: m.Component = { view: () => null };

function match(load: () => Promise<m.ComponentTypes>): Promise<unknown> {
	return Promise.resolve(teacherRoute(load).onmatch?.({}, '/t', '/t'));
}

describe('teacherRoute', () => {
	beforeEach(() => {
		mocks.signedIn = true;
		mocks.capture.mockReset();
	});

	it('gives a signed-in teacher the screen', async () => {
		expect(await match(() => Promise.resolve(HOME))).toBe(HOME);
	});

	it('sends everyone else to the sign-in, and does not fetch the screen', async () => {
		mocks.signedIn = false;
		const routeSet = vi.spyOn(m.route, 'set').mockImplementation(() => undefined);
		const load = vi.fn(() => Promise.resolve(HOME));
		await match(load);
		expect(routeSet).toHaveBeenCalledWith('/login', { next: '/t' }, { replace: true });
		expect(load).not.toHaveBeenCalled();
	});

	it('answers a missing file with a screen and never rejects, so the routes cannot loop', async () => {
		const missing = new TypeError('Failed to fetch dynamically imported module');
		expect(await match(() => Promise.reject(missing))).toBe(ScreenUnavailable);
		expect(mocks.capture).toHaveBeenCalledWith(missing, { operation: 'teacherRoute.loadScreen' });
	});
});
