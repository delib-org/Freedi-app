import {
	addMinute,
	nextWriter,
	partElapsed,
	penLeftMs,
	runClock,
	startClock,
	stopClock,
} from '../models/classroom/needs';

const T0 = 1_800_000_000_000;
const clock = startClock(480_000, T0);
const rules = { penSeconds: 90 };
/** The game as the pen reads it: a plan's rules and the clock. */
const gameOf = (at = clock, of: object = rules) =>
	({ plan: { rules: of }, clock: at }) as unknown as Parameters<typeof penLeftMs>[1];
const table = { memberUids: ['a', 'b', 'c'], writerUid: 'a', writerFromMs: 10_000 };

describe('the time with the pen', () => {
	it('counts from the moment the pen was taken', () => {
		expect(penLeftMs(table, gameOf(clock), T0 + 10_000)).toBe(90_000);
		expect(penLeftMs(table, gameOf(clock), T0 + 40_000)).toBe(60_000);
		expect(penLeftMs(table, gameOf(clock), T0 + 200_000)).toBe(0);
	});

	it('stands while the class is stopped, and another minute for the class adds none', () => {
		const stopped = stopClock(clock, T0 + 40_000);
		expect(penLeftMs(table, gameOf(stopped), T0 + 400_000)).toBe(60_000);
		const again = addMinute(runClock(stopped, T0 + 400_000));
		expect(partElapsed(again, T0 + 410_000)).toBe(50_000);
		expect(penLeftMs(table, gameOf(again), T0 + 410_000)).toBe(50_000);
	});

	it('starts anew when the part does', () => {
		const late = { ...table, writerFromMs: 300_000 };
		expect(penLeftMs(late, gameOf(clock), T0 + 30_000)).toBe(60_000);
	});

	it('has no limit without a rule, a holder or someone to pass it to', () => {
		const at = T0 + 400_000;
		expect(penLeftMs(table, gameOf(clock, {}), at)).toBeNull();
		expect(penLeftMs(table, gameOf(clock, { penSeconds: 0 }), at)).toBeNull();
		expect(penLeftMs({ ...table, writerUid: undefined }, gameOf(clock), at)).toBeNull();
		expect(penLeftMs({ ...table, writerFromMs: undefined }, gameOf(clock), at)).toBeNull();
		expect(penLeftMs({ ...table, memberUids: ['a'] }, gameOf(clock), at)).toBeNull();
	});
});

describe('the time with the pen when each group goes at its own pace', () => {
	const own = { penSeconds: 90, ownPace: true };
	const held = { ...table, writerFromMs: T0 + 10_000, writerVisit: 7 };
	const game = (at = clock, stoppedMs = 0) =>
		({ ...gameOf(at, own), stepEnteredAt: 7, stoppedMs }) as ReturnType<typeof gameOf>;

	it('does not jump when the class goes on to another part', () => {
		const next = startClock(330_000, T0 + 30_000);
		expect(penLeftMs(held, game(), T0 + 29_000)).toBe(71_000);
		expect(penLeftMs(held, game(next), T0 + 31_000)).toBe(69_000);
	});

	it('stands while the clock is stopped, also after the class went on', () => {
		const stopped = stopClock(clock, T0 + 40_000);
		expect(penLeftMs(held, game(stopped), T0 + 400_000)).toBe(60_000);
		const again = runClock(stopped, T0 + 400_000);
		expect(penLeftMs(held, game(again, 360_000), T0 + 410_000)).toBe(50_000);
	});

	it('counts from the start of the part for a pen kept from another visit', () => {
		const stale = { ...held, writerVisit: 3 };
		expect(penLeftMs(stale, game(), T0 + 30_000)).toBe(60_000);
	});
});

describe('who writes next', () => {
	it('goes round the group', () => {
		expect(nextWriter(table)).toBe('b');
		expect(nextWriter({ ...table, writerUid: 'c' })).toBe('a');
		expect(nextWriter({ ...table, writerUid: 'left' })).toBe('a');
	});
});
