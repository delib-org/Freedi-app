import {
	calcAgreement,
	calcAgreementIndex,
	calcBinaryConsensus,
	calcLikeMindedness,
	calcMeanSentiment,
	calcSmoothedSEM,
} from '../utils/consensusCalculation';

/** The three totals every score is built from. */
type Totals = readonly [sum: number, sumSquares: number, n: number];

function totalsOf(...groups: ReadonlyArray<readonly [count: number, value: number]>): Totals {
	return groups.reduce<Totals>(
		([sum, sumSquares, n], [count, value]) => [
			sum + count * value,
			sumSquares + count * value * value,
			n + count,
		],
		[0, 0, 0],
	);
}

const SIX_FOR = totalsOf([6, 1]);
const THREE_AGAINST_THREE = totalsOf([3, 1], [3, -1]);

/**
 * The spread of votes is measured around the group's own mean, not around zero.
 * Measured around zero, six votes of +1 looked exactly as divided as a 3/3 split.
 */
describe('variance is measured around the mean', () => {
	it.each([
		['1 x +1', totalsOf([1, 1]), 0.027],
		['3 x +1', totalsOf([3, 1]), 0.478],
		['10 x +1', totalsOf([10, 1]), 0.798],
		['30 x +1', totalsOf([30, 1]), 0.926],
		['100 x +0.5', totalsOf([100, 0.5]), 0.489],
		['80 x +1, 20 x -1', totalsOf([80, 1], [20, -1]), 0.468],
		['15 x +1, 15 x -1', totalsOf([15, 1], [15, -1]), -0.295],
	])('scores %s as expected', (_votes, totals, expected) => {
		expect(calcAgreement(...totals)).toBeCloseTo(expected, 3);
	});

	it('is less uncertain about a united group than about a split one', () => {
		expect(calcSmoothedSEM(...SIX_FOR)).toBeLessThan(calcSmoothedSEM(...THREE_AGAINST_THREE));
	});

	it('reports a united group as more like-minded and more in agreement', () => {
		expect(calcLikeMindedness(...SIX_FOR)).toBeGreaterThan(
			calcLikeMindedness(...THREE_AGAINST_THREE),
		);
		expect(calcAgreementIndex(...SIX_FOR)).toBeGreaterThan(
			calcAgreementIndex(...THREE_AGAINST_THREE),
		);
	});

	it('ranks moderate support from everyone above an 80/20 split', () => {
		const everyoneHalfFor = calcAgreement(...totalsOf([100, 0.5]));
		const divided = calcAgreement(...totalsOf([80, 1], [20, -1]));

		expect(everyoneHalfFor).toBeGreaterThan(divided);
	});

	it('does not push a proposal below zero on its first vote of +1', () => {
		expect(calcAgreement(...totalsOf([1, 1]))).toBeGreaterThanOrEqual(0);
		expect(calcBinaryConsensus(1, 0)).toBeGreaterThanOrEqual(0);
	});

	it('treats united opposition as it treats united support', () => {
		expect(calcSmoothedSEM(...totalsOf([6, -1]))).toBe(calcSmoothedSEM(...SIX_FOR));
	});
});

describe('what measuring around the mean must not change', () => {
	it('scores a split whose mean is zero exactly as before', () => {
		// Exact doubles from the formula that measured around zero.
		expect(calcAgreement(0, 10, 10)).toBe(-0.49433273054173593);
		expect(calcSmoothedSEM(0, 10, 10)).toBe(0.27524094128159016);
	});

	it('still equals the mean when everyone has voted', () => {
		for (const totals of [
			SIX_FOR,
			THREE_AGAINST_THREE,
			totalsOf([80, 1], [20, -1]),
			totalsOf([100, 0.5]),
		]) {
			const [sum, , n] = totals;
			expect(calcAgreement(...totals, n)).toBe(calcMeanSentiment(sum, n));
		}
	});

	it('returns a number, not NaN, when the stored sum of squares is incomplete', () => {
		// Whole votes always leave a variance above zero. Old documents that lack
		// some or all of their squares do not, and a root of that would be NaN.
		expect(calcSmoothedSEM(3, 0, 3)).toBe(0);
		expect(calcAgreement(3, 0, 3)).toBe(1);
	});
});
