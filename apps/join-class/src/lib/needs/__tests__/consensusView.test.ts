import { describe, expect, it } from 'vitest';
import { textBody } from '@freedi/shared-types';
import type { NeedsResults } from '@freedi/shared-types';
import { gameAt } from './gameFixture';
import {
	consensusOf,
	consensusView,
	ownResult,
	podiumOf,
	scoreShare,
	scoreText,
	shownScore,
} from '../consensusView';
import type { ScoredProposal } from '../consensusView';
import { winningChoices } from '../resultsView';

const groups = [1, 2, 3, 4].map((n) => ({ tableId: `t${n}`, n, nameIndex: n - 1, size: 3 }));
const one = (tableId: string, score: number | null, n = 9) => ({
	tableId,
	ranked: score !== null,
	...(score === null ? {} : { score }),
	n,
	N: 12,
	faces: [1, 1, 2, 3, 2],
});
function results(outcome: string, change: Partial<NeedsResults> = {}): NeedsResults {
	return {
		basis: 'consensus',
		order: [],
		winnerIds: [],
		winners: [],
		champions: {},
		goal: { share: 0.3, best: 0.42, reached: true },
		consensus: {
			outcome,
			leadingIds: [],
			proposals: [one('t1', 0.42), one('t2', 0.35), one('t3', -0.1), one('t4', null, 2)],
			minRatings: 3,
			students: 15,
		},
		computedAt: 1,
		needsVersion: 1,
		...change,
	} as NeedsResults;
}
const view = (found: NeedsResults, textOf?: (tableId: string) => string) =>
	consensusView({ groups, results: found }, found.consensus!, textOf);

describe('the score on a screen', () => {
	it('is shown from -100 to 100, rounded', () => {
		expect(shownScore(0.424)).toBe(42);
		expect(shownScore(-0.126)).toBe(-13);
		expect(Object.is(shownScore(-0.001), 0)).toBe(true);
	});

	it('carries its sign as text', () => {
		expect(scoreText(0.42)).toBe('+42');
		expect(scoreText(0)).toBe('0');
		expect(scoreText(-0.12)).toBe('−12');
	});

	it('stands on the line with 0 in the middle', () => {
		expect([-1, 0, 0.5, 1, 3].map(scoreShare)).toEqual([0, 0.5, 0.75, 1, 1]);
	});
});

describe('the results of a game that rates', () => {
	it('are read only from results with the consensus basis', () => {
		expect(consensusOf(results('winner'))).not.toBeNull();
		expect(consensusOf({ ...results('winner'), basis: 'comparison' })).toBeNull();
		expect(consensusOf(undefined)).toBeNull();
	});

	it('show the winning proposal first, with its text, and the others by score', () => {
		const won = results('winner', {
			winnerIds: ['t1'],
			winners: [{ tableId: 't1', body: textBody('We clean on Sunday') }],
		});
		const found = view(won);

		expect(found.outcome).toBe('winner');
		expect(found.top).toEqual([
			expect.objectContaining({ tableId: 't1', text: 'We clean on Sunday', score: 0.42 }),
		]);
		expect(found.others.map(({ tableId, score }) => [tableId, score])).toEqual([
			['t2', 0.35],
			['t3', -0.1],
			['t4', null],
		]);
		expect(found.goalReached).toBe(true);
	});

	it('show the leading proposals together, as equals', () => {
		const found = view(
			results('leading', {
				consensus: { ...results('leading').consensus!, leadingIds: ['t1', 't2'] },
			}),
		);

		expect(found.outcome).toBe('leading');
		expect(found.top.map(({ tableId }) => tableId)).toEqual(['t1', 't2']);
	});

	it('have nothing on top when the class does not agree', () => {
		const found = view(results('none', { goal: { share: 0.3, best: -0.1, reached: false } }));

		expect(found.top).toEqual([]);
		expect(found.goalReached).toBe(false);
		expect(found.others).toHaveLength(4);
	});

	it('read the texts a screen holds, for the teacher who reads every group’s', () => {
		const found = view(results('none'), (tableId) => `text of ${tableId}`);

		expect(found.others[0].text).toBe('text of t1');
	});

	it('find a group’s own proposal, or nothing for a group that was not in play', () => {
		const found = view(results('none'));

		expect(ownResult(found, 't3')?.score).toBe(-0.1);
		expect(ownResult(found, 't9')).toBeNull();
		expect(ownResult(found, undefined)).toBeNull();
	});
});

describe('the podium', () => {
	const scored = (tableId: string, score: number | null) =>
		({ tableId, score, ranked: score !== null }) as ScoredProposal;
	const places = (top: ScoredProposal[], others: ScoredProposal[]) =>
		podiumOf({ top, others }).map(({ place, proposals }) => [
			place,
			proposals.map(({ tableId }) => tableId),
		]);

	it('has the winner and the next two', () => {
		const others = [scored('b', 0.3), scored('c', 0.1), scored('d', 0.05)];

		expect(places([scored('a', 0.5)], others)).toEqual([
			[1, ['a']],
			[2, ['b']],
			[3, ['c']],
		]);
	});

	it('gives the leading proposals the first place together, and the next one the third', () => {
		expect(places([scored('a', 0.5), scored('b', 0.45)], [scored('c', 0.1)])).toEqual([
			[1, ['a', 'b']],
			[3, ['c']],
		]);
	});

	it('is full when three or more share the first place', () => {
		const top = [scored('a', 0.5), scored('b', 0.5), scored('c', 0.45)];

		expect(places(top, [scored('d', 0.1)])).toEqual([[1, ['a', 'b', 'c']]]);
	});

	it('lets equal scores, as they are shown, share a place', () => {
		const others = [scored('b', 0.301), scored('c', 0.299), scored('d', 0.1)];

		expect(places([scored('a', 0.5)], others)).toEqual([
			[1, ['a']],
			[2, ['b', 'c']],
		]);
	});

	it('leaves out a proposal without a score, and is empty without agreement', () => {
		expect(places([scored('a', 0.5)], [scored('b', null)])).toEqual([[1, ['a']]]);
		expect(places([], [scored('b', -0.1)])).toEqual([]);
	});
});

describe('what the class chose, after the game', () => {
	const winners = [
		{ tableId: 't1', body: textBody('We clean on Sunday') },
		{ tableId: 't2', body: textBody('We clean on Monday') },
	];
	const order = [{ tableId: 't1', place: 1, score: 0.42, cover: 0 }];

	it('is the winning proposal with its agreement score', () => {
		const game = gameAt(8, 0, {
			results: results('winner', { winnerIds: ['t1'], winners, order }),
		});

		expect(winningChoices(game)).toEqual([
			{ tableId: 't1', text: 'We clean on Sunday', percent: 0, score: 0.42 },
		]);
	});

	it('is nothing while proposals only lead', () => {
		expect(winningChoices(gameAt(8, 0, { results: results('leading', { winners }) }))).toEqual([]);
	});

	it('keeps the percent of a game that compared', () => {
		const compared = results('winner', {
			basis: 'comparison',
			winnerIds: ['t1'],
			winners: [winners[0]],
			order: [{ tableId: 't1', place: 1, score: 5, cover: 0.75 }],
		});

		expect(winningChoices(gameAt(8, 0, { results: compared }))).toEqual([
			{ tableId: 't1', text: 'We clean on Sunday', percent: 75 },
		]);
	});
});
