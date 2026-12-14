import { describe, expect, it } from 'vitest';
import { ExpressionError, evaluateExpression, listIdentifiers } from '../expression';

describe('evaluateExpression', () => {
	it('respects precedence and parentheses', () => {
		expect(evaluateExpression('2 + 3 * 4', {})).toBe(14);
		expect(evaluateExpression('(2 + 3) * 4', {})).toBe(20);
		expect(evaluateExpression('10 - 4 - 3', {})).toBe(3);
		expect(evaluateExpression('24 / 4 / 2', {})).toBe(3);
		expect(evaluateExpression('2 * 3 + 4 * 5', {})).toBe(26);
	});

	it('handles unary minus', () => {
		expect(evaluateExpression('-3 + 5', {})).toBe(2);
		expect(evaluateExpression('2 * -3', {})).toBe(-6);
		expect(evaluateExpression('-(2 + 3)', {})).toBe(-5);
		expect(evaluateExpression('--4', {})).toBe(4);
		expect(evaluateExpression('- x / 2', { x: 8 })).toBe(-4);
	});

	it('reads numbers with decimals and exponents', () => {
		expect(evaluateExpression('0.727', {})).toBe(0.727);
		expect(evaluateExpression('1e9 / 1e8', {})).toBe(10);
	});

	it('evaluates min and max', () => {
		expect(evaluateExpression('min(1, 0.15)', {})).toBe(0.15);
		expect(evaluateExpression('max(0, a - th)', { a: 0.2, th: 0.3 })).toBe(0);
		expect(evaluateExpression('max(0, a - th)', { a: 0.5, th: 0.25 })).toBe(0.25);
		expect(evaluateExpression('min(max(1, 2), 3) * 2', {})).toBe(4);
	});

	it('reads identifiers, including the p. prefix', () => {
		expect(evaluateExpression('E * s * d', { E: 100, s: 0.5, d: 0.2 })).toBe(10);
		expect(evaluateExpression('C - p.C', { C: 60, 'p.C': 315 })).toBe(-255);
	});

	it('compares, giving 1 or 0', () => {
		expect(evaluateExpression('m > 0', { m: 0.06 })).toBe(1);
		expect(evaluateExpression('m > 0', { m: 0 })).toBe(0);
		expect(evaluateExpression('m <= 0', { m: 0 })).toBe(1);
		expect(evaluateExpression('1 + 1 == 2', {})).toBe(1);
		expect(evaluateExpression('1 != 1', {})).toBe(0);
		expect(evaluateExpression('2 >= 3', {})).toBe(0);
		expect(evaluateExpression('2 < 3', {})).toBe(1);
	});

	it('divides', () => {
		expect(evaluateExpression('dT / N', { dT: 300, N: 4 })).toBe(75);
		expect(evaluateExpression('1 / 4 * 2', {})).toBe(0.5);
	});

	it('throws on division by zero', () => {
		expect(() => evaluateExpression('1 / x', { x: 0 })).toThrow(ExpressionError);
	});

	it('throws on an unknown identifier', () => {
		expect(() => evaluateExpression('E * missing', { E: 1 })).toThrow(/Unknown identifier "missing"/);
	});

	it('does not read inherited object properties', () => {
		expect(() => evaluateExpression('constructor', {})).toThrow(ExpressionError);
		expect(() => evaluateExpression('toString', {})).toThrow(ExpressionError);
	});

	it('rejects anything outside the grammar', () => {
		const bad = ['', '   ', '2 +', '(1 + 2', '1 2', 'pow(2, 3)', 'min(1)', 'a.b.c', '2 ** 3', 'x = 1', 'a[0]', '"x"', '1; 2'];
		bad.forEach((expression) => {
			expect(() => evaluateExpression(expression, { a: 1, x: 1 }), expression).toThrow(ExpressionError);
		});
	});
});

describe('listIdentifiers', () => {
	it('lists each name once, without function names', () => {
		expect(listIdentifiers('E * s * (c * (1 - short) - short * p.pr) + min(E, 1)')).toEqual([
			'E',
			's',
			'c',
			'short',
			'p.pr',
		]);
	});
});
