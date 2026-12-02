import { formatClock, isLastStretch, warnThresholdMs } from '../clock';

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
	it('is 10 seconds on short turns', () => {
		expect(warnThresholdMs(30_000)).toBe(10_000);
		expect(warnThresholdMs(60_000)).toBe(10_000);
	});

	it('is 10% on longer turns', () => {
		expect(warnThresholdMs(180_000)).toBe(18_000);
	});

	it('is capped at 30 seconds', () => {
		expect(warnThresholdMs(600_000)).toBe(30_000);
	});

	it('flags only the end of the turn, not zero', () => {
		expect(isLastStretch(11_000, 60_000)).toBe(false);
		expect(isLastStretch(10_000, 60_000)).toBe(true);
		expect(isLastStretch(0, 60_000)).toBe(false);
	});
});
