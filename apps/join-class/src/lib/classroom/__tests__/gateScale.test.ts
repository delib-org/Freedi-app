import { describe, expect, it } from 'vitest';
import { barGeometry, gateLabel, labelAlign, scalePosition, signedScore } from '../gateScale';

describe('gate scale', () => {
	it('puts -1, 0 and +1 at the start, the middle and the end', () => {
		expect(scalePosition(-1)).toBe(0);
		expect(scalePosition(0)).toBe(0.5);
		expect(scalePosition(1)).toBe(1);
		expect(scalePosition(0.6)).toBeCloseTo(0.8);
	});

	it('clamps values past the scale and ignores NaN', () => {
		expect(scalePosition(3)).toBe(1);
		expect(scalePosition(-3)).toBe(0);
		expect(scalePosition(Number.NaN)).toBe(0.5);
	});

	it('grows a negative bar left of 0 in the disagree colour', () => {
		const bar = barGeometry(-0.34);
		expect(bar.side).toBe('disagree');
		expect(bar.span).toBeCloseTo(0.17);
		expect(bar.from).toBeCloseTo(0.5 - 0.17);
	});

	it('grows a positive bar right of 0 in the agree colour', () => {
		const bar = barGeometry(0.52);
		expect(bar.side).toBe('agree');
		expect(bar.from).toBe(0.5);
		expect(bar.span).toBeCloseTo(0.26);
	});

	it('draws nothing at exactly 0 and fills half the track at the extremes', () => {
		expect(barGeometry(0)).toEqual({ side: 'none', from: 0.5, span: 0 });
		expect(barGeometry(1)).toMatchObject({ side: 'agree', span: 0.5 });
		expect(barGeometry(-1)).toMatchObject({ side: 'disagree', from: 0, span: 0.5 });
	});

	it('writes the sign into the score', () => {
		expect(signedScore(0.52)).toBe('+0.52');
		expect(signedScore(-0.34)).toBe('−0.34');
		expect(signedScore(0)).toBe('0.00');
		expect(signedScore(-0.001)).toBe('0.00');
	});

	it('writes the gate as a decimal on the scale', () => {
		expect(gateLabel(0.6)).toBe('0.6');
		expect(gateLabel(1)).toBe('1');
		expect(gateLabel(0.05)).toBe('0.05');
	});

	it('aligns labels near the ends inwards', () => {
		expect(labelAlign(0)).toBe('start');
		expect(labelAlign(0.5)).toBe('center');
		expect(labelAlign(0.8)).toBe('center');
		expect(labelAlign(0.95)).toBe('end');
	});

	it('ends a bar exactly on the gate line when consensus equals the gate', () => {
		const bar = barGeometry(0.6);
		expect(bar.from + bar.span).toBeCloseTo(scalePosition(0.6));
	});
});
