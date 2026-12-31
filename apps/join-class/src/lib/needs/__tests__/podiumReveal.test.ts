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
	podium?: { from: number; at: number },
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
const states = (from: number, now = AT + ROLL_MS) => {
	const { stateOf } = revealOf(gameOf({ from, at: AT }), now);

	return [3, 2, 1].map(stateOf);
};

describe('revealOf', () => {
	it('opens the places from the third to the first', () => {
		expect(states(4)).toEqual(['waiting', 'waiting', 'waiting']);
		expect(states(3)).toEqual(['risen', 'waiting', 'waiting']);
		expect(states(2)).toEqual(['risen', 'risen', 'waiting']);
		expect(states(1)).toEqual(['risen', 'risen', 'risen']);
	});

	it('rolls the drums first, and is done only after the last roll', () => {
		expect(states(1, AT + 1)).toEqual(['risen', 'risen', 'rolling']);
		expect(revealOf(gameOf({ from: 1, at: AT }), AT + 1).done).toBe(false);
		expect(revealOf(gameOf({ from: 1, at: AT }), AT + ROLL_MS).done).toBe(true);
	});

	it('knows whose turn it is to talk and what the next press opens', () => {
		const reveal = revealOf(gameOf({ from: 3, at: AT }), AT + ROLL_MS);
		expect([reveal.current?.place, reveal.next?.place]).toEqual([3, 2]);
	});

	it('a proposal hidden while places are closed never opens the first place', () => {
		const left = [one('a', 0.6), one('b', 0.4)];
		const both = revealOf(gameOf({ from: 2, at: AT }, left), AT + ROLL_MS);
		expect([both.done, both.stateOf(1), both.next?.place]).toEqual([false, 'waiting', 1]);
		const third = revealOf(gameOf({ from: 3, at: AT }, left), AT + ROLL_MS);
		expect([third.stateOf(2), third.next?.place]).toEqual(['waiting', 2]);
	});

	it('goes from the third to the first when two share it', () => {
		const tied = [one('a', 0.6), one('b', 0.4), one('c', 0.4), one('d', 0.1)];
		expect(revealOf(gameOf({ from: 4, at: AT }, tied), AT).next?.place).toBe(2);
	});

	it('shows everything in an older game, and where nobody stands on a podium', () => {
		expect(revealOf(gameOf(), AT).done).toBe(true);
		expect(revealOf(gameOf({ from: 4, at: AT }, []), AT).done).toBe(true);
	});

	it('does not roll for minutes on a device whose clock is wrong', () => {
		expect(revealOf(gameOf({ from: 3, at: AT }), AT - 600_000).rolling).toBeNull();
	});
});
