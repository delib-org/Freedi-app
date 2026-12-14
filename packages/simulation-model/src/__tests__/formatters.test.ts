import { describe, expect, it } from 'vitest';
import { big, nis, nisNumber, num, pct } from '../formatters';

/** The prototype's functions, copied as they are, to compare against. */
function prototypeNis(x: number): string {
	const r = Math.round(x / 5) * 5;

	return (r < 0 ? 'מינוס ' : '') + Math.abs(r).toLocaleString('he-IL') + ' ₪';
}

describe('nis', () => {
	it('rounds to the nearest 5 and adds the sign', () => {
		expect(nis(334.6)).toBe('335 ₪');
		expect(nis(100.38)).toBe('100 ₪');
		expect(nis(702.66)).toBe('705 ₪');
		expect(nis(96.25)).toBe('95 ₪');
		expect(nis(2.4)).toBe('0 ₪');
		expect(nis(2.5)).toBe('5 ₪');
		expect(nis(0)).toBe('0 ₪');
	});

	it('writes negatives with the word minus', () => {
		expect(nis(-109.8)).toBe('מינוס 110 ₪');
		expect(nis(-1)).toBe('0 ₪');
	});

	it('separates thousands', () => {
		expect(nis(4674)).toBe('4,675 ₪');
		expect(nis(18695)).toBe('18,695 ₪');
		expect(nis(1234567)).toBe('1,234,565 ₪');
		expect(nis(-12345)).toBe('מינוס 12,345 ₪');
	});

	it('matches the prototype function', () => {
		[0, 3, 59.38, 334.6, 999.9, 1000, 4674, 18695, 1234567.8, -1, -109.8, -5000].forEach((x) => {
			expect(nis(x)).toBe(prototypeNis(x));
		});
	});

	it('nisNumber leaves the sign out', () => {
		expect(nisNumber(100.38)).toBe('100');
		expect(nisNumber(4674)).toBe('4,675');
	});
});

describe('pct', () => {
	it('gives one decimal at most', () => {
		expect(pct(0.06)).toBe('6%');
		expect(pct(0.1)).toBe('10%');
		expect(pct(0.07500000000000001)).toBe('7.5%');
		expect(pct(0.003)).toBe('0.3%');
		expect(pct(0)).toBe('0%');
		expect(pct(0.5)).toBe('50%');
		expect(pct(0.1234)).toBe('12.3%');
	});
});

describe('big', () => {
	it('writes billions with one decimal', () => {
		expect(big(2007600000)).toBe('2 מיליארד ₪');
		expect(big(3478258800)).toBe('3.5 מיליארד ₪');
		expect(big(1e9)).toBe('1 מיליארד ₪');
	});

	it('writes whole millions below a billion', () => {
		expect(big(412500000)).toBe('413 מיליון ₪');
		expect(big(47192796.61)).toBe('47 מיליון ₪');
		expect(big(999999999)).toBe('1000 מיליון ₪');
	});
});

describe('num', () => {
	it('writes a plain number', () => {
		expect(num(60)).toBe('60');
		expect(num(1)).toBe('1');
		expect(num(0.03)).toBe('0.03');
		expect(num(3000000)).toBe('3,000,000');
		expect(num(1234.5678)).toBe('1,234.568');
		expect(num(-2.5)).toBe('-2.5');
	});
});
