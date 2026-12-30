import { describe, expect, it } from 'vitest';
import { addMinute, runClock, startClock, stopClock } from '@freedi/shared-types';
import { digitsOf } from '../clockView';
import { roundReading, roundView } from '../speakerView';
import type { RoundView } from '../speakerView';
import { FIXTURE_NOW as T0, gameAt } from './gameFixture';

const S = 1000;
const ROUND = 4;
const withBreaks = gameAt(ROUND, 1, { enteredAt: T0 });
/** A game that started before there was time to prepare between turns: it goes on as it was. */
const game = {
	...withBreaks,
	clock: startClock(180 * S, T0),
	plan: {
		...withBreaks.plan,
		rules: { ...withBreaks.plan.rules, turnGapSeconds: undefined },
	},
};
const table = (memberUids: string[], seatedAt?: Record<string, number>) => ({
	memberUids,
	seatedAt,
});
const three = table(['a', 'b', 'c']);
const told = ({ turns }: RoundView): string[] =>
	turns.map(({ state, inSeconds }) => (state === 'next' ? `next ${digitsOf(inSeconds)}` : state));

describe('roundView', () => {
	it('gives each of three a whole minute, one after the other', () => {
		const start = roundView(game, three, T0, 'b');
		expect(start).toMatchObject({ mode: 'other', speakerUid: 'a', seconds: 60, eachSeconds: 60 });
		expect(told(start)).toEqual(['now', 'next 1:00', 'next 2:00']);
		const second = roundView(game, three, T0 + 75 * S, 'b');
		expect(second).toMatchObject({ mode: 'mine', speakerUid: 'b', seconds: 45, share: 0.75 });
		expect(told(second)).toEqual(['done', 'now', 'next 0:45']);
	});

	it('lets a pair go on together after both spoke', () => {
		const view = roundView(game, table(['a', 'b']), T0 + 130 * S, 'a');
		expect(view).toMatchObject({ mode: 'open', speakerUid: null, seconds: 0 });
		expect(told(view)).toEqual(['done', 'done']);
	});

	it('gives four an equal share of the round', () => {
		const view = roundView(game, table(['a', 'b', 'c', 'd']), T0 + 140 * S, 'd');
		expect(view).toMatchObject({ mode: 'mine', eachSeconds: 45 });
	});

	it('has no round for one alone, nor for an empty group', () => {
		expect(roundView(game, table(['a']), T0, 'a').mode).toBe('solo');
		expect(roundView(game, table([]), T0).mode).toBe('solo');
	});

	it('stands with the clock and goes on where it stood', () => {
		const stopped = { ...game, clock: stopClock(game.clock, T0 + 70 * S) };
		const later = roundView(stopped, three, T0 + 500 * S, 'c');
		expect(later).toMatchObject({ speakerUid: 'b', seconds: 50 });
		expect(told(later)).toEqual(['done', 'now', 'next 0:50']);
		const running = { ...game, clock: runClock(stopped.clock, T0 + 500 * S) };
		expect(roundView(running, three, T0 + 500 * S, 'c')).toEqual(later);
	});

	it('a minute more never moves the speaker', () => {
		const longer = { ...game, clock: addMinute(game.clock) };
		expect(roundView(longer, three, T0 + 80 * S, 'b')).toEqual(
			roundView(game, three, T0 + 80 * S, 'b'),
		);
	});

	it('a latecomer speaks last, also when the clock stood, and only if the round has time', () => {
		const joined = table(['a', 'b', 'late'], { late: T0 + 30 * S });
		const view = roundView(game, joined, T0 + 40 * S, 'late');
		expect(view.speakerUid).toBe('a');
		expect(told(view)).toEqual(['now', 'next 0:20', 'next 1:20']);

		const full = table(['a', 'b', 'c', 'late'], { late: T0 + 30 * S });
		expect(told(roundView(game, full, T0 + 40 * S))[3]).toBe('after');
		expect(roundView(game, full, T0 + 40 * S).speakerUid).toBe('a');

		const stood = { ...game, clock: { ...game.clock, partStartedAt: T0 + 60 * S } };
		expect(roundView(stood, full, T0 + 100 * S).eachSeconds).toBe(60);
	});

	it('reads otherwise exactly when the second or the speaker changes', () => {
		const at = (ms: number): string => roundReading(roundView(game, three, T0 + ms, 'a'));
		expect(at(100)).toBe(at(900));
		expect(at(900)).not.toBe(at(1100));
		expect(at(59_900)).not.toBe(at(60_100));
	});
});

describe('the time to prepare between two turns', () => {
	it('counts down for the next one, whose time has not started', () => {
		const view = roundView(withBreaks, three, T0 + 62 * S, 'b');

		expect(view).toMatchObject({ mode: 'mine', preparing: true, seconds: 3, share: 0.6 });
		expect(told(view)).toEqual(['done', 'next 0:03', 'next 1:08']);
	});

	it('then gives the whole minute', () => {
		const view = roundView(withBreaks, three, T0 + 65 * S, 'b');

		expect(view).toMatchObject({ mode: 'mine', preparing: false, seconds: 60, share: 1 });
	});

	it('a bigger group shares the same round, and ends with the others', () => {
		const four = table(['a', 'b', 'c', 'd']);
		const end = T0 + 190 * S;

		expect(roundView(withBreaks, four, T0).eachSeconds).toBe(43);
		expect(roundView(withBreaks, four, end - S, 'd').mode).toBe('mine');
		expect(roundView(withBreaks, four, end, 'd').mode).toBe('open');
	});

	it('is drawn again when the preparing ends', () => {
		const at = (ms: number): string => roundReading(roundView(withBreaks, three, T0 + ms, 'b'));

		expect(at(64_900)).not.toBe(at(65_000));
	});
});
