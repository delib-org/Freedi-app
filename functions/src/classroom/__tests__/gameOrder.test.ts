import { nextGameOrder } from '../gameWrites';

describe('nextGameOrder', () => {
	it('starts at 0 and follows the highest order, not the count', () => {
		expect(nextGameOrder([])).toBe(0);
		expect(nextGameOrder([0, 1, 2])).toBe(3);
		// game 1 was removed: two games left, the new one must not take order 2 again
		expect(nextGameOrder([0, 2])).toBe(3);
		expect(nextGameOrder([undefined, 4])).toBe(5);
	});
});
