import { enteredLastStretch, formatClock, isLastStretch, warnThresholdMs } from '../clock';

describe('formatClock', () => {
	it('formats minutes and seconds', () => {
		expect(formatClock(60_000)).toBe('1:00');
		expect(formatClock(605_000)).toBe('10:05');
		expect(formatClock(1_800_000)).toBe('30:00');
	});

	it('rounds up, so 0:00 only shows at the very end', () => {
		expect(formatClock(59_001)).toBe('1:00');
		expect(formatClock(1)).toBe('0:01');
		expect(formatClock(0)).toBe('0:00');
		expect(formatClock(-500)).toBe('0:00');
	});
});

describe('last stretch', () => {
	it('is the last 30 seconds', () => {
		expect(warnThresholdMs(60_000)).toBe(30_000);
		expect(warnThresholdMs(180_000)).toBe(30_000);
		expect(warnThresholdMs(600_000)).toBe(30_000);
	});

	it('covers at most half of a short turn', () => {
		expect(warnThresholdMs(30_000)).toBe(15_000);
		expect(warnThresholdMs(15_000)).toBe(7_500);
	});

	it('flags only the end of the turn, not zero', () => {
		expect(isLastStretch(31_000, 180_000)).toBe(false);
		expect(isLastStretch(30_000, 180_000)).toBe(true);
		expect(isLastStretch(0, 180_000)).toBe(false);
	});
});

describe('entering the last stretch', () => {
	it('fires once, on the crossing frame only', () => {
		expect(enteredLastStretch(30_100, 29_990, 180_000)).toBe(true);
		expect(enteredLastStretch(29_990, 29_900, 180_000)).toBe(false);
		expect(enteredLastStretch(40_000, 35_000, 180_000)).toBe(false);
	});

	it('does not fire at zero', () => {
		expect(enteredLastStretch(10, 0, 180_000)).toBe(false);
	});
});
