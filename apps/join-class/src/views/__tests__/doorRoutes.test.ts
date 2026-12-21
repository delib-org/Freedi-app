// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import m from 'mithril';

const doors = vi.hoisted(() => ({
	googleSignedIn: false,
	authReady: Promise.resolve(),
	wordLoads: 0,
	capture: vi.fn(),
	warm: vi.fn(),
	worker: vi.fn(),
}));

vi.mock('@/lib/i18n', () => ({
	t: (key: string) => key,
	loadDoorWords: () => {
		doors.wordLoads += 1;

		return Promise.resolve();
	},
}));
vi.mock('@/lib/user', () => ({
	waitForAuthReady: () => doors.authReady,
	isGoogleSignedIn: () => doors.googleSignedIn,
}));
vi.mock('@/lib/sentry', () => ({ captureException: doors.capture }));
vi.mock('@/lib/firebase', () => ({ warmGooglePopup: doors.warm }));
vi.mock('@/lib/serviceWorker', () => ({ requestServiceWorker: doors.worker }));
vi.mock('@/views/doorScreens', () => ({}));

import { DoorUnavailable, createDoorRoutes, type DoorScreens } from '../doorRoutes';

const SCREENS = {
	FrontDoor: { view: () => null },
	Login: { view: () => null },
} as DoorScreens;

function match(resolver: m.RouteResolver, path: string): Promise<unknown> {
	return Promise.resolve(resolver.onmatch?.({}, path, path));
}

describe('doorRoutes', () => {
	const routeSet = vi.fn();
	const fetchScreens = vi.fn<() => Promise<DoorScreens>>();

	beforeEach(() => {
		doors.googleSignedIn = false;
		doors.authReady = Promise.resolve();
		doors.wordLoads = 0;
		doors.capture.mockReset();
		doors.warm.mockReset();
		doors.worker.mockReset();
		routeSet.mockReset();
		fetchScreens.mockReset().mockResolvedValue(SCREENS);
		vi.spyOn(m.route, 'set').mockImplementation(routeSet);
	});

	afterEach(() => {
		vi.restoreAllMocks();
	});

	it('gives the front door to a visitor who is not a signed-in teacher', async () => {
		const { frontDoorRoute } = createDoorRoutes(fetchScreens);

		expect(await match(frontDoorRoute, '/')).toBe(SCREENS.FrontDoor);
		expect(routeSet).not.toHaveBeenCalled();
	});

	it('asks for the door before auth has answered, so the two waits overlap', async () => {
		let authAnswers: () => void = () => undefined;
		doors.authReady = new Promise<void>((resolve) => (authAnswers = resolve));
		const { frontDoorRoute } = createDoorRoutes(fetchScreens);

		const matched = match(frontDoorRoute, '/');
		expect(fetchScreens).toHaveBeenCalledTimes(1);
		expect(doors.wordLoads).toBe(1);

		authAnswers();
		expect(await matched).toBe(SCREENS.FrontDoor);
	});

	it('sends a signed-in teacher from the front door to the teacher home', async () => {
		doors.googleSignedIn = true;
		const { frontDoorRoute } = createDoorRoutes(fetchScreens);

		const screen = await match(frontDoorRoute, '/');

		expect(routeSet).toHaveBeenCalledWith('/t', undefined, { replace: true });
		expect(screen).not.toBe(SCREENS.FrontDoor);
		expect(doors.worker).toHaveBeenCalled();
	});

	it('gives the sign-in screen and warms the Google popup meanwhile', async () => {
		const { loginRoute } = createDoorRoutes(fetchScreens);

		expect(await match(loginRoute, '/login')).toBe(SCREENS.Login);
		expect(doors.warm).toHaveBeenCalled();
	});

	it('fetches the doors once for the early start and both routes', async () => {
		const { frontDoorRoute, loginRoute, startDoorScreens } = createDoorRoutes(fetchScreens);

		startDoorScreens();
		await match(frontDoorRoute, '/');
		await match(loginRoute, '/login');

		expect(fetchScreens).toHaveBeenCalledTimes(1);
		expect(doors.wordLoads).toBe(1);
	});

	it('shows a retry screen and reports it when the door did not arrive', async () => {
		fetchScreens.mockRejectedValue(new Error('chunk did not load'));
		const { frontDoorRoute, startDoorScreens } = createDoorRoutes(fetchScreens);

		// The early start must not leave an unhandled rejection behind it.
		startDoorScreens();
		const screen = await match(frontDoorRoute, '/');

		expect(screen).toBe(DoorUnavailable);
		expect(doors.capture).toHaveBeenCalledWith(expect.any(Error), {
			operation: 'doorRoutes.loadDoorScreens',
		});
	});

	it('asks again on the next visit after a failed fetch', async () => {
		fetchScreens.mockRejectedValueOnce(new Error('chunk did not load'));
		const { loginRoute } = createDoorRoutes(fetchScreens);

		expect(await match(loginRoute, '/login')).toBe(DoorUnavailable);
		expect(await match(loginRoute, '/login')).toBe(SCREENS.Login);
		expect(fetchScreens).toHaveBeenCalledTimes(2);
	});

	it('the retry screen says there is no connection and offers to try again', () => {
		const root = document.createElement('div');
		m.render(root, m(DoorUnavailable));

		expect(root.querySelector('h1[role="alert"]')?.textContent).toBe('lesson.code.offline');
		expect(root.querySelector('button')?.textContent).toBe('entry.retry');
	});
});
