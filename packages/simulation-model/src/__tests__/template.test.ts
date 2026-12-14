import { describe, expect, it } from 'vitest';
import { conditionHolds, listPlaceholders, renderTemplate } from '../template';

const scope = { C: 455.056, S: 334.6, m: 0.06, brands: 2007600000, dT: 289854900 };

describe('renderTemplate', () => {
	it('formats placeholders', () => {
		expect(renderTemplate('חוסכת כ־{nis:C} בחודש במקום {nis:S}', scope)).toBe('חוסכת כ־455 ₪ בחודש במקום 335 ₪');
		expect(renderTemplate('בכ־{pct:m}', scope)).toBe('בכ־6%');
		expect(renderTemplate('כ־{big:brands}', scope)).toBe('כ־2 מיליארד ₪');
	});

	it('allows a simple expression inside a placeholder', () => {
		expect(renderTemplate('כ־{big:dT*12} בשנה', scope)).toBe('כ־3.5 מיליארד ₪ בשנה');
		expect(renderTemplate('{nis: C - S }', scope)).toBe('120 ₪');
	});

	it('fills ready-made texts', () => {
		expect(renderTemplate('חוסך כ־{rangeShort} בחודש.', scope, { rangeShort: '100 עד 705 ₪' })).toBe(
			'חוסך כ־100 עד 705 ₪ בחודש.',
		);
	});

	it('leaves a text without placeholders as it is', () => {
		expect(renderTemplate('סיכון למקומות עבודה', scope)).toBe('סיכון למקומות עבודה');
	});

	it('throws on an unknown format, text or identifier', () => {
		expect(() => renderTemplate('{usd:C}', scope)).toThrow(/Unknown format/);
		expect(() => renderTemplate('{range}', scope)).toThrow(/Unknown placeholder/);
		expect(() => renderTemplate('{nis:nope}', scope)).toThrow(/Unknown identifier/);
	});
});

describe('conditionHolds', () => {
	it('is true without a condition', () => {
		expect(conditionHolds(undefined, scope)).toBe(true);
	});

	it('follows the condition', () => {
		expect(conditionHolds('m > 0', scope)).toBe(true);
		expect(conditionHolds('m <= 0', scope)).toBe(false);
		expect(conditionHolds('m > 0', { m: 0 })).toBe(false);
		expect(conditionHolds('m <= 0', { m: 0 })).toBe(true);
	});
});

describe('listPlaceholders', () => {
	it('splits format, expression and text names', () => {
		expect(listPlaceholders('{nis:C} {big:dT*12} {range}')).toEqual([
			{ raw: 'nis:C', format: 'nis', expression: 'C' },
			{ raw: 'big:dT*12', format: 'big', expression: 'dT*12' },
			{ raw: 'range', textName: 'range' },
		]);
	});
});
