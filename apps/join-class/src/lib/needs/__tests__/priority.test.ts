import { describe, expect, it } from 'vitest';
import type { ClassNeed } from '@freedi/shared-types';
import { byPriority, weightsOf } from '../priority';

const need = (n: number, points?: number): ClassNeed => ({
	needId: `n${n}`,
	text: `Need ${n}`,
	sourceCount: 1,
	points,
});

describe('the needs by what matters to the class', () => {
	it('puts the most points first, and keeps the order of equals', () => {
		const needs = [need(1, 2), need(2, 5), need(3), need(4, 2)];
		expect(byPriority(needs).map(({ needId }) => needId)).toEqual(['n2', 'n1', 'n4', 'n3']);
		expect(needs[0].needId).toBe('n1');
	});

	it('weighs by points, or all the same when nobody picked', () => {
		expect(weightsOf([need(1, 2), need(2, 5)])).toEqual({
			points: { n1: 2, n2: 5 },
			total: 7,
			nobodyPicked: false,
		});
		expect(weightsOf([need(1), need(2, 0)])).toEqual({
			points: { n1: 1, n2: 1 },
			total: 2,
			nobodyPicked: true,
		});
	});
});
