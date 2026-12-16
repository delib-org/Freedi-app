import { formatMapThreshold } from '../mapThreshold';

describe('formatMapThreshold', () => {
	it('shows agreement as a whole number with no percent sign', () => {
		expect(formatMapThreshold('consensus', 0.55)).toBe('55');
		expect(formatMapThreshold('consensus', -1)).toBe('-100');
	});

	it('keeps two decimals for an average rating', () => {
		expect(formatMapThreshold('average', 0.5)).toBe('0.50');
	});
});
