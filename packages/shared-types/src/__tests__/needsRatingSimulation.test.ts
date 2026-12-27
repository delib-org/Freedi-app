import {
	CLEAR_FIELD,
	CLOSE_FIELD,
	simulateComparison,
	simulateRating,
	summarize,
} from './helpers/classSimulation';
import type { Field, SimSummary } from './helpers/classSimulation';

const RUNS = 400;

const both = (field: Field): { rating: SimSummary; comparison: SimSummary } => ({
	rating: summarize((seed) => simulateRating(seed, field), RUNS),
	comparison: summarize((seed) => simulateComparison(seed, field), RUNS),
});

/**
 * 30 students in 15 groups of two, 15 proposals with a known "true" quality, 5 jokers (two give
 * random faces, two one face for everything, one only sad faces). Sets of 5; some ask for more.
 * The same class also plays the old step: three proposals, one placed under each of three needs.
 */
describe('a class of 30 with 15 proposals and 5 jokers, over 400 seeds', () => {
	const close = both(CLOSE_FIELD);
	const clear = both(CLEAR_FIELD);

	it('says what it found', () => {
		console.info('needs rating simulation', JSON.stringify({ close, clear }, null, 1));
		expect(close.rating.runs).toBe(RUNS);
	});

	it('a proposal that is clearly the best is on top nearly always, and wins in most classes', () => {
		expect(clear.rating.bestOnTop).toBeGreaterThan(0.97);
		expect(clear.rating.bestFirst).toBeGreaterThan(0.9);
		expect(clear.rating.bestWins).toBeGreaterThan(0.6);
	});

	it('in a close field the best is among the leading proposals in most classes', () => {
		expect(close.rating.bestOnTop).toBeGreaterThan(0.8);
		expect(close.rating.bestInThree).toBeGreaterThan(0.9);
		expect(close.rating.meanOnTop).toBeLessThan(3);
	});

	it('puts the best first more often than the comparison of three did', () => {
		expect(close.rating.bestFirst).toBeGreaterThan(close.comparison.bestFirst + 0.1);
		expect(clear.rating.bestFirst).toBeGreaterThan(clear.comparison.bestFirst + 0.05);
		expect(close.rating.bestOnTop).toBeGreaterThan(close.comparison.bestOnTop + 0.25);
	});

	it('gets every proposal judged by far more students, and about equally', () => {
		expect(close.rating.fewest).toBeGreaterThanOrEqual(10);
		expect(close.comparison.fewest).toBeLessThan(close.rating.fewest);
		expect(close.rating.widestGap).toBeLessThanOrEqual(6);
	});
});
