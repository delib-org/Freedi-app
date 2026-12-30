import { describe, expect, it } from 'vitest';
import type { ClassNeedsGame } from '@freedi/shared-types';
import { ROLL_MS, revealOf } from '../podiumReveal';

const AT = 1_000_000;
const one = (tableId: string, score: number) => ({
	tableId,
	ranked: true,
	score,
	n: 9,
	N: 12,
	faces: [],
});
const gameOf = (
	podium?: { shown: number; at: number },
	proposals = [one('a', 0.6), one('b', 0.4), one('c', 0.2), one('d', 0)],
) =>
	({
		groups: [],
		podium,
		results: {
			basis: 'consensus',
			winnerIds: proposals.length > 0 ? ['a'] : [],
			goal: { share: 0.3, best: 0.6, reached: true },
			consensus: { outcome: 'winner', leadingIds: [], proposals },
		},
	}) as unknown as Pick<ClassNeedsGame, 'groups' | 'results' | 'podium'>;
const states = (shown: number, now = AT + ROLL_MS) => {
	const { stateOf } = revealOf(gameOf({ shown, at: AT }), now);

	return [3, 2, 1].map(stateOf);
};

describe('revealOf', () => {
	it('opens the places from the third to the first', () => {
		expect(states(0)).toEqual(['waiting', 'waiting', 'waiting']);
		expect(states(1)).toEqual(['risen', 'waiting', 'waiting']);
		expect(states(2)).toEqual(['risen', 'risen', 'waiting']);
		expect(states(3)).toEqual(['risen', 'risen', 'risen']);
	});

	it('rolls the drums first, and is done only after the last roll', () => {
		expect(states(3, AT + 1)).toEqual(['risen', 'risen', 'rolling']);
		expect(revealOf(gameOf({ shown: 3, at: AT }), AT + 1).done).toBe(false);
		expect(revealOf(gameOf({ shown: 3, at: AT }), AT + ROLL_MS).done).toBe(true);
	});

	it('knows whose turn it is to talk and what the next press opens', () => {
		const reveal = revealOf(gameOf({ shown: 1, at: AT }), AT + ROLL_MS);
		expect([reveal.current?.place, reveal.next?.place]).toEqual([3, 2]);
	});

	it('shows everything in an older game, and where nobody stands on a podium', () => {
		expect(revealOf(gameOf(), AT).done).toBe(true);
		expect(revealOf(gameOf({ shown: 0, at: AT }, []), AT).done).toBe(true);
	});

	it('does not roll for minutes on a device whose clock is wrong', () => {
		expect(revealOf(gameOf({ shown: 1, at: AT }), AT - 600_000).rolling).toBeNull();
	});
});
