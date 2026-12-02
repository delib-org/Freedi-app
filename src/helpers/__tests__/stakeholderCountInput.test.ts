import { parseStakeholderCount } from '../stakeholderCountInput';

describe('parseStakeholderCount', () => {
	it('reads a whole number from 1', () => {
		expect(parseStakeholderCount('5')).toBe(5);
		expect(parseStakeholderCount(' 1200 ')).toBe(1200);
	});

	it('keeps the whole part of a decimal', () => {
		expect(parseStakeholderCount('7.9')).toBe(7);
	});

	it.each(['', '   ', '0', '-3', 'abc', '0.4'])('treats %p as no number', (text) => {
		expect(parseStakeholderCount(text)).toBeUndefined();
	});
});
