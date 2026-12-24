import { describe, expect, it } from 'vitest';
import { moveTo, picksFirst, rankOf, toggleRank } from '../pickRanking';

describe('ranking picks', () => {
	it('adds, takes away, and replaces the last one when the list is full', () => {
		expect(toggleRank([], 'n4', 3)).toEqual(['n4']);
		expect(toggleRank(['n4', 'n1'], 'n4', 3)).toEqual(['n1']);
		expect(toggleRank(['n4', 'n1', 'n2'], 'n9', 3)).toEqual(['n4', 'n1', 'n9']);
		expect(toggleRank(['n4'], 'n9', 1)).toEqual(['n9']);
	});

	it('moves a pick to a place, stops at the ends, and never moves an unpicked one', () => {
		expect(moveTo(['n1', 'n2', 'n3'], 'n3', 0)).toEqual(['n3', 'n1', 'n2']);
		expect(moveTo(['n1', 'n2', 'n3'], 'n1', 1)).toEqual(['n2', 'n1', 'n3']);
		expect(moveTo(['n1', 'n2'], 'n1', -1)).toEqual(['n1', 'n2']);
		expect(moveTo(['n1', 'n2'], 'n1', 9)).toEqual(['n2', 'n1']);
		expect(moveTo(['n1', 'n2'], 'n7', 0)).toEqual(['n1', 'n2']);
	});

	it('puts the picks on top in their order and the rest as they were', () => {
		const needs = ['n1', 'n2', 'n3', 'n4'].map((needId) => ({ needId }));
		const order = picksFirst(needs, ['n3', 'gone', 'n1']).map(({ needId }) => needId);
		expect(order).toEqual(['n3', 'n1', 'n2', 'n4']);
		expect(rankOf(['n3', 'n1'], 'n1')).toBe(2);
		expect(rankOf(['n3'], 'n1')).toBe(0);
	});
});
