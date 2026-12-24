import {
	clampTurnLength,
	stepTurnLength,
	MAX_SECONDS,
	MIN_SECONDS,
	DEFAULT_SECONDS,
} from '../turnLength';

describe('turnLength', () => {
	it('clamps to the allowed range', () => {
		expect(clampTurnLength(1)).toBe(MIN_SECONDS);
		expect(clampTurnLength(99999)).toBe(MAX_SECONDS);
		expect(clampTurnLength(90.4)).toBe(90);
		expect(clampTurnLength(Number.NaN)).toBe(DEFAULT_SECONDS);
	});

	it('steps by 15 seconds', () => {
		expect(stepTurnLength(60, 1)).toBe(75);
		expect(stepTurnLength(60, -1)).toBe(45);
	});

	it('snaps an odd length to the 15-second grid', () => {
		expect(stepTurnLength(50, 1)).toBe(60);
		expect(stepTurnLength(50, -1)).toBe(45);
	});

	it('never steps past the bounds', () => {
		expect(stepTurnLength(MIN_SECONDS, -1)).toBe(MIN_SECONDS);
		expect(stepTurnLength(MAX_SECONDS, 1)).toBe(MAX_SECONDS);
	});
});
