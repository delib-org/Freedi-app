import { pause, remainingMs, reset, resume, setTurn, start, tick } from '../turn';

describe('turn', () => {
	const LENGTH = 60_000;

	it('counts down from an end timestamp', () => {
		const running = start(setTurn(LENGTH), 1_000);

		expect(remainingMs(running, 1_000)).toBe(LENGTH);
		expect(remainingMs(running, 31_000)).toBe(30_000);
		expect(remainingMs(running, 999_999)).toBe(0);
	});

	it('keeps the time left across a pause', () => {
		const paused = pause(start(setTurn(LENGTH), 0), 20_000);

		expect(paused.state).toBe('paused');
		expect(remainingMs(paused, 500_000)).toBe(40_000);

		const resumed = resume(paused, 500_000);

		expect(remainingMs(resumed, 510_000)).toBe(30_000);
	});

	it('reaches timeUp once the end passes', () => {
		const running = start(setTurn(LENGTH), 0);

		expect(tick(running, 59_999).state).toBe('running');
		expect(tick(running, 60_000).state).toBe('timeUp');
	});

	it('restarts the same length for the next speaker', () => {
		const ended = tick(start(setTurn(LENGTH), 0), 60_000);
		const next = start(ended, 70_000);

		expect(remainingMs(next, 70_000)).toBe(LENGTH);
	});

	it('reset returns to Set with the length kept', () => {
		const back = reset(start(setTurn(LENGTH), 0));

		expect(back).toEqual({ state: 'set', turnMs: LENGTH });
	});

	it('ignores pause and resume in the wrong phase', () => {
		const set = setTurn(LENGTH);

		expect(pause(set, 0)).toBe(set);
		expect(resume(set, 0)).toBe(set);
	});
});
