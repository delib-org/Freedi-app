import {
	ADD_MINUTE_MS,
	CLOCK_STATE,
	EARLY_MS,
	ENDING_MS,
	NUDGE_BASE_DELAY_MS,
	NUDGE_SPREAD_MS,
	SWEEP_GRACE_MS,
	addMinute,
	buildNeedsPlan,
	clockForPart,
	defaultNeedsSteps,
	effectiveNow,
	firstPosition,
	idleClock,
	isDue,
	isEnding,
	isOverdue,
	nextPosition,
	nudgeDelayMs,
	overClock,
	remaining,
	runClock,
	startClock,
	stopClock,
} from '../models/classroom/needs';
import type { ClassGameSnapshot } from '../models/classroom/classPlanModel';

const T0 = 1_000_000;
const snapshot = (): ClassGameSnapshot => ({
	questions: [],
	paragraphs: [],
	introVideos: [],
	settings: { classGameKind: 'needs' },
});

describe('needs clock', () => {
	it('remaining: running counts down to zero, never below', () => {
		const clock = startClock(90_000, T0);
		expect(remaining(clock, T0)).toBe(90_000);
		expect(remaining(clock, T0 + 30_000)).toBe(60_000);
		expect(remaining(clock, T0 + 90_000)).toBe(0);
		expect(remaining(clock, T0 + 500_000)).toBe(0);
	});

	it('remaining: idle shows the planned length, over shows 0, stopped stands', () => {
		expect(remaining(idleClock(45_000), T0)).toBe(45_000);
		expect(remaining(overClock(startClock(10_000, T0), T0 + 5_000), T0 + 9_999)).toBe(0);
		const stopped = stopClock(startClock(90_000, T0), T0 + 20_000);
		expect(remaining(stopped, T0 + 20_000)).toBe(70_000);
		expect(remaining(stopped, T0 + 600_000)).toBe(70_000);
	});

	it('stop then run keeps the time left, however long it stood', () => {
		const running = startClock(90_000, T0);
		const stopped = stopClock(running, T0 + 20_000);
		expect(stopped.state).toBe(CLOCK_STATE.stopped);
		const again = runClock(stopped, T0 + 200_000);
		expect(again.state).toBe(CLOCK_STATE.running);
		expect(again.partStartedAt).toBe(T0 + 180_000);
		expect(again.endsAt).toBe(T0 + 270_000);
		expect(remaining(again, T0 + 200_000)).toBe(70_000);
		expect(again.stoppedAt).toBeUndefined();
	});

	it('stop and run are no-ops in the wrong state', () => {
		const idle = idleClock(10_000);
		expect(stopClock(idle, T0)).toBe(idle);
		const running = startClock(10_000, T0);
		expect(runClock(running, T0 + 5)).toBe(running);
		const stopped = stopClock(running, T0 + 1);
		expect(stopClock(stopped, T0 + 2)).toBe(stopped);
	});

	it('addMinute adds 60 s while running or stopped, and nothing otherwise', () => {
		const running = addMinute(startClock(30_000, T0));
		expect(running.endsAt).toBe(T0 + 30_000 + ADD_MINUTE_MS);
		expect(running.addedMs).toBe(ADD_MINUTE_MS);
		expect(running.plannedMs).toBe(30_000);
		const stopped = addMinute(stopClock(startClock(30_000, T0), T0 + 10_000));
		expect(remaining(stopped, T0 + 99_999)).toBe(20_000 + ADD_MINUTE_MS);
		const idle = idleClock(0);
		expect(addMinute(idle)).toBe(idle);
		expect(addMinute(addMinute(startClock(1_000, T0))).addedMs).toBe(2 * ADD_MINUTE_MS);
	});

	it('isDue: only a running clock, and not before endsAt - EARLY_MS', () => {
		const clock = startClock(10_000, T0);
		expect(isDue(clock, T0 + 10_000 - EARLY_MS - 1)).toBe(false);
		expect(isDue(clock, T0 + 10_000 - EARLY_MS)).toBe(true);
		expect(isDue(stopClock(clock, T0 + 1), T0 + 99_999)).toBe(false);
		expect(isDue(idleClock(0), T0)).toBe(false);
		expect(isDue(overClock(clock, T0), T0 + 99_999)).toBe(false);
	});

	it('isOverdue waits for the sweep grace', () => {
		const clock = startClock(10_000, T0);
		expect(isOverdue(clock, T0 + 10_000 + SWEEP_GRACE_MS - 1)).toBe(false);
		expect(isOverdue(clock, T0 + 10_000 + SWEEP_GRACE_MS)).toBe(true);
	});

	it('isEnding covers the last seconds, also while stopped', () => {
		const clock = startClock(60_000, T0);
		expect(isEnding(clock, T0 + 60_000 - ENDING_MS - 1)).toBe(false);
		expect(isEnding(clock, T0 + 60_000 - ENDING_MS)).toBe(true);
		expect(isEnding(clock, T0 + 60_000)).toBe(false);
		expect(isEnding(stopClock(clock, T0 + 55_000), T0 + 99_999)).toBe(true);
		expect(isEnding(idleClock(5_000), T0)).toBe(false);
	});

	it('effectiveNow freezes at stoppedAt', () => {
		const stopped = stopClock(startClock(60_000, T0), T0 + 7);
		expect(effectiveNow(stopped, T0 + 9_999)).toBe(T0 + 7);
		expect(effectiveNow(startClock(1, T0), T0 + 5)).toBe(T0 + 5);
	});

	it('clockForPart runs timed parts and idles untimed ones', () => {
		expect(clockForPart({ key: 'a', seconds: 90 }, T0)).toMatchObject({
			state: 'running',
			endsAt: T0 + 90_000,
		});
		expect(clockForPart({ key: 'mixing', seconds: 0, until: 'work' }, T0)).toMatchObject({
			state: 'idle',
			plannedMs: 0,
		});
	});

	it('overClock never moves endsAt into the future and drops stoppedAt', () => {
		const stopped = stopClock(startClock(60_000, T0), T0 + 10);
		const over = overClock(stopped, T0 + 20);
		expect(over.state).toBe('over');
		expect(over.endsAt).toBe(T0 + 20);
		expect('stoppedAt' in over).toBe(false);
	});

	describe('positions', () => {
		const plan = buildNeedsPlan(snapshot());

		it('walks every part of every step, then ends', () => {
			let at: { stepIndex: number; partIndex: number } | null = { stepIndex: 0, partIndex: 0 };
			let count = 0;
			const seen: string[] = [];
			while (at) {
				seen.push(`${at.stepIndex}.${at.partIndex}`);
				at = nextPosition(plan, at.stepIndex, at.partIndex);
				count++;
				if (count > 100) throw new Error('loop');
			}
			const expected = plan.steps.reduce((n, s) => n + s.parts.length, 0);
			expect(seen).toHaveLength(expected);
			expect(seen[0]).toBe('0.0');
			expect(seen[seen.length - 1]).toBe(
				`${plan.steps.length - 1}.${plan.steps[8].parts.length - 1}`,
			);
		});

		it('moves within a step first', () => {
			expect(nextPosition(plan, 4, 0)).toEqual({ stepIndex: 4, partIndex: 1 });
			expect(nextPosition(plan, 4, 1)).toEqual({ stepIndex: 5, partIndex: 0 });
		});

		it('returns null past the end or for an unknown step', () => {
			expect(nextPosition(plan, 99, 0)).toBeNull();
			expect(nextPosition(plan, 8, 1)).toBeNull();
		});

		it('firstPosition is part 0 of an existing step', () => {
			expect(firstPosition(plan, 6)).toEqual({ stepIndex: 6, partIndex: 0 });
			expect(firstPosition(plan, 9)).toBeNull();
			expect(firstPosition(plan, -1)).toBeNull();
		});

		it('default rows match the plan', () => {
			expect(defaultNeedsSteps()).toHaveLength(plan.steps.length);
		});
	});

	describe('nudgeDelayMs', () => {
		it('is within base .. base + spread and stable per uid', () => {
			for (const uid of ['a', 'student-17', 'x'.repeat(40), '']) {
				const delay = nudgeDelayMs(uid);
				expect(delay).toBeGreaterThanOrEqual(NUDGE_BASE_DELAY_MS);
				expect(delay).toBeLessThan(NUDGE_BASE_DELAY_MS + NUDGE_SPREAD_MS);
				expect(nudgeDelayMs(uid)).toBe(delay);
			}
		});

		it('spreads thirty phones over many different delays', () => {
			const delays = new Set(Array.from({ length: 30 }, (_, i) => nudgeDelayMs(`uid-${i}`)));
			expect(delays.size).toBeGreaterThan(20);
		});
	});
});
