import { describe, expect, it } from 'vitest';
import { ratingRoundOf, textBody } from '@freedi/shared-types';
import type { ClassNeed, RatingCard } from '@freedi/shared-types';
import { gameAt } from './gameFixture';
import {
	isRatingOpen,
	marksMissing,
	missingChoices,
	ratedKeys,
	ratingHand,
	ratingLine,
	readyAt,
} from '../ratingView';

const RATE_STEP = 7;
const card = (key: string, set = 1, round = 1, at = 1_000): RatingCard => ({
	key,
	body: textBody(`Plan ${key}`),
	round,
	set,
	at,
});
const hand = (
	cards: RatingCard[],
	faces: Record<string, number>,
	left = 0,
	folded: string[] = [],
) => ratingHand({ cards, left }, faces, new Set(folded), 1);

describe('the parts of the rating', () => {
	it('rates in the first and the last part only', () => {
		expect([2, 3, 4, 7].map((part) => isRatingOpen(gameAt(RATE_STEP, part)))).toEqual([
			false,
			true,
			false,
			true,
		]);
	});

	it('is the second round from the improve part on', () => {
		expect([1, 3, 4, 5, 6, 7].map((part) => ratingRoundOf(gameAt(RATE_STEP, part)))).toEqual([
			1, 1, 2, 2, 2, 2,
		]);
	});

	it('asks for a missing need in the first rating only', () => {
		expect(marksMissing(gameAt(RATE_STEP, 3))).toBe(true);
		expect(marksMissing(gameAt(RATE_STEP, 7))).toBe(false);
	});
});

describe('the hand', () => {
	const five = ['a', 'b', 'c', 'd', 'e'].map((key) => card(key));

	it('counts the first set while it is open', () => {
		const view = hand(five, { a: 1, b: 0 }, 6);

		expect(view.progress).toEqual({ rated: 2, of: 5 });
		expect(view.firstSetDone).toBe(false);
		expect(view.allRated).toBe(false);
		expect(view.open.map(({ key }) => key)).toEqual(['a', 'b', 'c', 'd', 'e']);
	});

	it('counts everything in hand once the first set is done', () => {
		const faces = Object.fromEntries(five.map(({ key }) => [key, 0.5]));
		const more = [...five, card('f', 2), card('g', 2)];
		const view = hand(more, faces, 4);

		expect(view.firstSetDone).toBe(true);
		expect(view.progress).toEqual({ rated: 5, of: 7 });
		expect(view.allRated).toBe(false);
	});

	it('folds what had a face when the list last changed, the newest first', () => {
		const view = hand(five, { a: 1, b: 1, c: 1 }, 0, ['a', 'b']);

		expect(view.folded.map(({ key }) => key)).toEqual(['b', 'a']);
		expect(view.open.map(({ key }) => key)).toEqual(['c', 'd', 'e']);
	});

	it('does not count a face of a proposal that left the hand', () => {
		expect(ratedKeys(five, { a: 1, gone: 1 })).toEqual(new Set(['a']));
		expect(hand(five, { gone: 1 }).progress.rated).toBe(0);
	});

	it('counts all the cards when none is of this round', () => {
		const view = ratingHand({ cards: five, left: 0 }, { a: 1 }, new Set(), 2);

		expect(view.progress).toEqual({ rated: 1, of: 5 });
	});
});

describe('the line under the list', () => {
	const cards = [card('a'), card('b')];
	const now = { round: 1, over: false, retrying: false };

	it('says how far the student is', () => {
		expect(ratingLine(hand(cards, { a: 1 }), now)).toEqual({
			key: 'needs.rate.progress',
			params: { n: 1, m: 2 },
		});
	});

	it('offers more only when everything in hand has a face', () => {
		expect(ratingLine(hand(cards, { a: 1, b: 1 }, 3), now)).toEqual({
			key: 'needs.rate.open',
			more: 3,
		});
		expect(ratingLine(hand(cards, { a: 1 }, 3), now).more).toBeUndefined();
	});

	it('says when all is rated: results come only after the second rating', () => {
		const all = hand(cards, { a: 1, b: 1 });

		expect(ratingLine(all, now).key).toBe('needs.rate.done_first');
		expect(ratingLine(all, { ...now, round: 2 }).key).toBe('needs.rate.done');
	});

	it('says that time is up, and that a face is still on its way', () => {
		const some = hand(cards, { a: 1 });

		expect(ratingLine(some, { ...now, round: 2, over: true }).key).toBe('needs.rate.over');
		expect(ratingLine(some, { ...now, over: true }).key).toBe('needs.clock.over');
		expect(ratingLine(some, { ...now, retrying: true }).key).toBe('needs.rate.retrying');
	});
});

describe('the reading time', () => {
	const game = gameAt(RATE_STEP, 1, { enteredAt: 5_000 });
	const cards = [card('a', 1, 1, 1_000), card('b', 1, 1, 1_000), card('c', 2, 1, 20_000)];

	it('wakes the first face one reading time after the part opened', () => {
		expect(readyAt(cards[0], cards, {}, game)).toBe(8_000);
	});

	it('asks for one more reading time for each face already given in the set', () => {
		expect(readyAt(cards[1], cards, { a: 1 }, game)).toBe(11_000);
	});

	it('counts a later set from when it came', () => {
		expect(readyAt(cards[2], cards, { a: 1, b: 1 }, game)).toBe(23_000);
	});
});

describe('which need is missing', () => {
	const needs: ClassNeed[] = [3, 1, 2, 4].map((n) => ({
		needId: `n${n}`,
		text: `Need ${n}`,
		sourceCount: 1,
	}));

	it('lists my three first, in my order, then the others by their number', () => {
		expect(missingChoices(needs, ['n4', 'n2']).map(({ needId }) => needId)).toEqual([
			'n4',
			'n2',
			'n1',
			'n3',
		]);
	});

	it('lists all by number for a student who picked nothing', () => {
		expect(missingChoices(needs, []).map(({ needId }) => needId)).toEqual(['n1', 'n2', 'n3', 'n4']);
	});
});
