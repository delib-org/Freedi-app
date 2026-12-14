import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ImpactEstimate, Statement } from '@freedi/shared-types';

interface Listener {
	name: string;
	target: { path: string; constraints: string[] };
	onNext: (snap: unknown) => void;
	onError: (error: { code: string }) => void;
	stop: ReturnType<typeof vi.fn>;
}

const listeners: Listener[] = [];

vi.mock('mithril', () => ({ default: { redraw: vi.fn() } }));
vi.mock('@/lib/firebase', () => ({
	db: {},
	collection: (_db: unknown, path: string) => path,
	where: (field: string, op: string, value: unknown) => `${field} ${op} ${String(value)}`,
	query: (path: string, ...constraints: string[]) => ({ path, constraints }),
}));
vi.mock('@/lib/resilientListeners', () => ({
	resilientOnSnapshot: (
		name: string,
		target: Listener['target'],
		onNext: Listener['onNext'],
		onError: Listener['onError'],
	) => {
		const stop = vi.fn();
		listeners.push({ name, target, onNext, onError, stop });

		return stop;
	},
}));

import {
	ARRIVAL_ANNOUNCE_MS,
	classmateEstimateSource,
	estimateArrived,
	estimateFor,
	estimateSettings,
	stopImpactEstimates,
	studentEstimatesLoaded,
	syncImpactEstimates,
	teacherEstimatesLoaded,
} from '../impactEstimateStore';
import { estimateOf } from './estimateFixtures';

function lesson(impactEstimate?: object, statementId = 'm1'): Statement {
	return { statementId, statementSettings: { impactEstimate } } as unknown as Statement;
}

function snap(estimates: ImpactEstimate[], fromCache = false): unknown {
	return { docs: estimates.map((e) => ({ data: () => e })), metadata: { fromCache } };
}

const queries = (): Record<string, string[]> =>
	Object.fromEntries(listeners.map((l) => [l.name, l.target.constraints]));

describe('impactEstimateStore', () => {
	beforeEach(() => {
		vi.useFakeTimers();
		listeners.length = 0;
		vi.spyOn(console, 'error').mockImplementation(() => undefined);
	});

	afterEach(() => {
		stopImpactEstimates();
		vi.useRealTimers();
		vi.restoreAllMocks();
	});

	it('opens no listener while the feature is off', () => {
		syncImpactEstimates({ main: lesson(), role: 'student', uid: 'u1' });
		syncImpactEstimates({
			main: lesson({ enabled: false, showToClassmates: true }),
			role: 'teacher',
			uid: 't',
		});

		expect(listeners).toEqual([]);
		expect(estimateSettings().enabled).toBe(false);
		expect(classmateEstimateSource()).toBeNull();
	});

	it('a student listens to their own estimates only, with exactly the allowed query', () => {
		syncImpactEstimates({ main: lesson({ enabled: true }), role: 'student', uid: 'u1' });

		expect(listeners.map((l) => l.target.path)).toEqual(['impactEstimates']);
		expect(queries()).toEqual({ impactEstimatesOwn: ['mainId == m1', 'authorId == u1'] });
	});

	it('with the classmates switch on, a second listener reads the ready estimates of the lesson', () => {
		syncImpactEstimates({
			main: lesson({ enabled: true, showToClassmates: true }),
			role: 'student',
			uid: 'u1',
		});

		expect(queries()).toEqual({
			impactEstimatesOwn: ['mainId == m1', 'authorId == u1'],
			impactEstimatesClass: ['mainId == m1', 'status == ready'],
		});
	});

	it('the teacher listens to every estimate of her lesson', () => {
		syncImpactEstimates({
			main: lesson({ enabled: true, showToClassmates: true }),
			role: 'teacher',
			uid: 't',
		});

		expect(queries()).toEqual({ impactEstimatesTeacher: ['mainId == m1'] });
	});

	it('drawing again does not subscribe again; a signed-out student has no listener', () => {
		const input = { main: lesson({ enabled: true }), role: 'student' as const, uid: 'u1' };
		syncImpactEstimates(input);
		syncImpactEstimates(input);
		expect(listeners).toHaveLength(1);

		syncImpactEstimates({ ...input, uid: null });
		expect(listeners[0].stop).toHaveBeenCalled();
		expect(listeners).toHaveLength(1);
	});

	it('switching the feature or the class switch off closes the listener', () => {
		syncImpactEstimates({
			main: lesson({ enabled: true, showToClassmates: true }),
			role: 'student',
			uid: 'u1',
		});
		const classListener = listeners.find((l) => l.name === 'impactEstimatesClass');
		syncImpactEstimates({ main: lesson({ enabled: true }), role: 'student', uid: 'u1' });
		expect(classListener?.stop).toHaveBeenCalled();
		expect(classmateEstimateSource()).toBeNull();

		syncImpactEstimates({ main: lesson({ enabled: false }), role: 'student', uid: 'u1' });
		expect(listeners.every((l) => l.stop.mock.calls.length === 1)).toBe(true);
		expect(estimateFor('p1')).toBeNull();
	});

	it('leaving the lesson detaches everything', () => {
		syncImpactEstimates({
			main: lesson({ enabled: true, showToClassmates: true }),
			role: 'student',
			uid: 'u1',
		});
		listeners[0].onNext(snap([estimateOf()]));
		stopImpactEstimates();

		expect(listeners.every((l) => l.stop.mock.calls.length === 1)).toBe(true);
		expect(estimateFor('p1')).toBeNull();
		expect(estimateSettings().enabled).toBe(false);
	});

	it('serves the estimates and knows when everything has answered', () => {
		syncImpactEstimates({
			main: lesson({ enabled: true, showToClassmates: true }),
			role: 'student',
			uid: 'u1',
		});
		expect(studentEstimatesLoaded()).toBe(false);
		listeners[0].onNext(snap([estimateOf()]));
		expect(studentEstimatesLoaded()).toBe(false);
		listeners[1].onNext(snap([estimateOf({ proposalId: 'p2' })]));

		expect(studentEstimatesLoaded()).toBe(true);
		expect(estimateFor('p1')?.proposalId).toBe('p1');
		expect(classmateEstimateSource()?.of('p2')?.proposalId).toBe('p2');
		expect(teacherEstimatesLoaded()).toBe(false);
	});

	it('a listener error is logged and never thrown', () => {
		syncImpactEstimates({ main: lesson({ enabled: true }), role: 'student', uid: 'u1' });

		expect(() => listeners[0].onError({ code: 'permission-denied' })).not.toThrow();
		expect(console.error).toHaveBeenCalled();
	});

	it("announces the author's line once when it arrives, never for what was already there", () => {
		syncImpactEstimates({ main: lesson({ enabled: true }), role: 'student', uid: 'u1' });
		listeners[0].onNext(snap([estimateOf()]));
		expect(estimateArrived()).toBe(false);

		listeners[0].onNext(snap([estimateOf(), estimateOf({ proposalId: 'p2', status: 'pending' })]));
		expect(estimateArrived()).toBe(false);
		listeners[0].onNext(snap([estimateOf(), estimateOf({ proposalId: 'p2' })]));
		expect(estimateArrived()).toBe(true);

		vi.advanceTimersByTime(ARRIVAL_ANNOUNCE_MS);
		expect(estimateArrived()).toBe(false);
		listeners[0].onNext(snap([estimateOf(), estimateOf({ proposalId: 'p2' })]));
		expect(estimateArrived()).toBe(false);
	});
});
