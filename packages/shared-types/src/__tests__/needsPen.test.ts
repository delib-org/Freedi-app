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
const table = { memberUids: ['a', 'b', 'c'], writerUid: 'a', writerFromMs: 10_000 };

describe('the time with the pen', () => {
	it('counts from the moment the pen was taken', () => {
		expect(penLeftMs(table, rules, clock, T0 + 10_000)).toBe(90_000);
		expect(penLeftMs(table, rules, clock, T0 + 40_000)).toBe(60_000);
		expect(penLeftMs(table, rules, clock, T0 + 200_000)).toBe(0);
	});

	it('stands while the class is stopped, and another minute for the class adds none', () => {
		const stopped = stopClock(clock, T0 + 40_000);
		expect(penLeftMs(table, rules, stopped, T0 + 400_000)).toBe(60_000);
		const again = addMinute(runClock(stopped, T0 + 400_000));
		expect(partElapsed(again, T0 + 410_000)).toBe(50_000);
		expect(penLeftMs(table, rules, again, T0 + 410_000)).toBe(50_000);
	});

	it('starts anew when the part does', () => {
		const late = { ...table, writerFromMs: 300_000 };
		expect(penLeftMs(late, rules, clock, T0 + 30_000)).toBe(60_000);
	});

	it('has no limit without a rule, a holder or someone to pass it to', () => {
		const at = T0 + 400_000;
		expect(penLeftMs(table, {}, clock, at)).toBeNull();
		expect(penLeftMs(table, { penSeconds: 0 }, clock, at)).toBeNull();
		expect(penLeftMs({ ...table, writerUid: undefined }, rules, clock, at)).toBeNull();
		expect(penLeftMs({ ...table, writerFromMs: undefined }, rules, clock, at)).toBeNull();
		expect(penLeftMs({ ...table, memberUids: ['a'] }, rules, clock, at)).toBeNull();
	});
});

describe('who writes next', () => {
	it('goes round the group', () => {
		expect(nextWriter(table)).toBe('b');
		expect(nextWriter({ ...table, writerUid: 'c' })).toBe('a');
		expect(nextWriter({ ...table, writerUid: 'left' })).toBe('a');
	});
});
