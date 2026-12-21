import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const plansListen = vi.hoisted(() => vi.fn());
const lessonsListen = vi.hoisted(() => vi.fn());

const fbSignOut = vi.hoisted(() => vi.fn());

vi.mock('firebase/auth', () => ({ signOut: fbSignOut }));
vi.mock('../firebase', () => ({ auth: {} }));
vi.mock('mithril', () => ({ default: { redraw: vi.fn() } }));
vi.mock('../classPlans', () => ({ subscribeToClassPlans: plansListen }));
vi.mock('../joinSubscriptions', () => ({ subscribeToClassLessons: lessonsListen }));
vi.mock('../needs/gamePlaces', () => ({
	createGamePlaces: () => ({
		follow: vi.fn(),
		placed: <T>(lessons: T): T => lessons,
		stop: vi.fn(),
	}),
}));

import { LIBRARY_LINGER_MS, watchLibrary } from '../teacherLibrary';
import { signOut } from '../user';

const stopPlans = vi.fn();
const stopLessons = vi.fn();
let pushPlans: (plans: never[]) => void = () => undefined;
let pushLessons: (lessons: never[]) => void = () => undefined;

describe('the shared teacher library', () => {
	beforeEach(() => {
		vi.useFakeTimers();
		plansListen.mockReset();
		lessonsListen.mockReset();
		fbSignOut.mockReset();
		stopPlans.mockReset();
		stopLessons.mockReset();
		plansListen.mockImplementation((_uid: string, cb: (plans: never[]) => void) => {
			pushPlans = cb;

			return stopPlans;
		});
		lessonsListen.mockImplementation((_uid: string, cb: (lessons: never[]) => void) => {
			pushLessons = cb;

			return stopLessons;
		});
	});

	afterEach(() => {
		vi.runAllTimers();
		vi.useRealTimers();
	});

	it('opens the two queries once for two screens and replays the last answer', () => {
		const home = vi.fn();
		const stopHome = watchLibrary('t1', home);
		pushPlans([]);
		pushLessons([]);
		const plan = vi.fn();
		const stopPlan = watchLibrary('t1', plan);

		expect(plansListen).toHaveBeenCalledTimes(1);
		expect(lessonsListen).toHaveBeenCalledTimes(1);
		expect(plan).toHaveBeenCalledWith({ plans: [], lessons: [], ready: true });
		stopHome();
		stopPlan();
	});

	it('closes both queries after the last screen left and the linger is over', () => {
		const stop = watchLibrary('t2', vi.fn());
		stop();
		vi.advanceTimersByTime(LIBRARY_LINGER_MS + 1);

		expect(stopPlans).toHaveBeenCalledTimes(1);
		expect(stopLessons).toHaveBeenCalledTimes(1);
	});

	// FREEDI-APP-3S: listeners still open at sign-out are re-sent with no user and denied.
	it.each([
		['on screen', false],
		['lingering', true],
	])('closes both queries before signing out while %s', async (_label, screenLeft) => {
		const stop = watchLibrary('t3', vi.fn());
		if (screenLeft) stop();
		let closedInTime = false;
		fbSignOut.mockImplementation(async () => {
			closedInTime = stopPlans.mock.calls.length === 1 && stopLessons.mock.calls.length === 1;
		});
		await signOut();

		expect(closedInTime).toBe(true);
		stop();
		vi.runAllTimers();
		expect(stopPlans).toHaveBeenCalledTimes(1);
	});

	it('opens fresh queries when the same teacher signs in again', async () => {
		watchLibrary('t4', vi.fn());
		await signOut();
		const stop = watchLibrary('t4', vi.fn());

		expect(plansListen).toHaveBeenCalledTimes(2);
		stop();
	});
});
