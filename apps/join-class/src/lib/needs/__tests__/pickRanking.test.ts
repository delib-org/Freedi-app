import { describe, expect, it } from 'vitest';
import { picksFirst, raise, rankOf, toggleRank } from '../pickRanking';

describe('ranking picks', () => {
	it('adds, takes away, and replaces the last one when the list is full', () => {
		expect(toggleRank([], 'n4', 3)).toEqual(['n4']);
		expect(toggleRank(['n4', 'n1'], 'n4', 3)).toEqual(['n1']);
		expect(toggleRank(['n4', 'n1', 'n2'], 'n9', 3)).toEqual(['n4', 'n1', 'n9']);
		expect(toggleRank(['n4'], 'n9', 1)).toEqual(['n9']);
	});

	it('raises a pick one place, and never the first or an unpicked one', () => {
		expect(raise(['n1', 'n2', 'n3'], 'n3')).toEqual(['n1', 'n3', 'n2']);
		expect(raise(['n1', 'n2'], 'n1')).toEqual(['n1', 'n2']);
		expect(raise(['n1', 'n2'], 'n7')).toEqual(['n1', 'n2']);
	});

	it('puts the picks on top in their order and the rest as they were', () => {
		const needs = ['n1', 'n2', 'n3', 'n4'].map((needId) => ({ needId }));
		const order = picksFirst(needs, ['n3', 'gone', 'n1']).map(({ needId }) => needId);
		expect(order).toEqual(['n3', 'n1', 'n2', 'n4']);
		expect(rankOf(['n3', 'n1'], 'n1')).toBe(2);
		expect(rankOf(['n3'], 'n1')).toBe(0);
	});
});
