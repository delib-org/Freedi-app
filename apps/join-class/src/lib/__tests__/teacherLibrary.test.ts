import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const plansListen = vi.hoisted(() => vi.fn());
const lessonsListen = vi.hoisted(() => vi.fn());

vi.mock('../classPlans', () => ({ subscribeToClassPlans: plansListen }));
vi.mock('../joinSubscriptions', () => ({ subscribeToClassLessons: lessonsListen }));

import { LIBRARY_LINGER_MS, watchLibrary } from '../teacherLibrary';

const stopPlans = vi.fn();
const stopLessons = vi.fn();
let pushPlans: (plans: never[]) => void = () => undefined;
let pushLessons: (lessons: never[]) => void = () => undefined;

describe('the shared teacher library', () => {
	beforeEach(() => {
		vi.useFakeTimers();
		plansListen.mockReset();
		lessonsListen.mockReset();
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
});
