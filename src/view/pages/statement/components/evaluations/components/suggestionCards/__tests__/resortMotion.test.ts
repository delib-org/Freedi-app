import { isResort } from '../resortMotion';

describe('isResort', () => {
	const key = (sort: string) => ({ resortKey: `${sort}-0--true-true-false` });

	it('is true when the reader picked another ordering', () => {
		expect(isResort({ previous: key('newest'), current: key('accepted') })).toBe(true);
	});

	it('is false for a live-vote reorder under the same ordering', () => {
		expect(isResort({ previous: key('accepted'), current: key('accepted') })).toBe(false);
	});

	it('is false on the first render, when nothing came before', () => {
		expect(isResort({ previous: undefined, current: key('newest') })).toBe(false);
		expect(isResort(undefined)).toBe(false);
	});

	it('ignores decision data of another shape', () => {
		expect(isResort({ previous: { other: 1 }, current: 'x' })).toBe(false);
		expect(isResort({ previous: { resortKey: 1 }, current: { resortKey: 2 } })).toBe(false);
	});
});
