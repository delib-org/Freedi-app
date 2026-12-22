import { describe, expect, it } from 'vitest';
import { planPageOf } from '../planPage';

const facts = { ownsPlan: true, hasGames: false, activityIds: ['g1'], addsActivity: false };

describe('planPageOf', () => {
	it('a plan with one activity is that activity’s editor', () => {
		expect(planPageOf(facts)).toEqual({ kind: 'editor', gameId: 'g1' });
	});

	it('stays when one more activity is being added', () => {
		expect(planPageOf({ ...facts, addsActivity: true })).toEqual({ kind: 'activities' });
	});

	it('several activities, or none yet, are a list', () => {
		expect(planPageOf({ ...facts, activityIds: ['g1', 'g2'] })).toEqual({ kind: 'activities' });
		expect(planPageOf({ ...facts, activityIds: [] })).toEqual({ kind: 'activities' });
	});

	it('an old game with no plan belongs to "משחקים"; anything else is not theirs', () => {
		expect(planPageOf({ ...facts, ownsPlan: false, hasGames: true })).toEqual({ kind: 'games' });
		expect(planPageOf({ ...facts, ownsPlan: false })).toEqual({ kind: 'notYours' });
	});
});
