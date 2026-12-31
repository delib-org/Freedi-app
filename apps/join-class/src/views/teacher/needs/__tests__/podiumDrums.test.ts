// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { ClassNeedsGame } from '@freedi/shared-types';

vi.mock('@/lib/firebase', () => ({}));
vi.mock('@/lib/sentry', () => ({ captureException: vi.fn() }));
const drums = vi.hoisted(() => vi.fn());
vi.mock('@/lib/drumRoll', () => ({ playDrumRoll: drums }));

import { needsStore } from '@/lib/needs/gameListeners';
import { FIXTURE_NOW, gameAt } from '@/lib/needs/__tests__/gameFixture';
import { watchPodium } from '../podiumDrums';

const results = {
	basis: 'consensus',
	winnerIds: ['a'],
	goal: { share: 0.3, best: 0.5, reached: true },
	consensus: {
		outcome: 'winner',
		leadingIds: [],
		proposals: ['a', 'b'].map((tableId, i) => ({
			tableId,
			ranked: true,
			score: 0.5 - i * 0.2,
			n: 9,
			N: 9,
			faces: [],
		})),
	},
} as unknown as ClassNeedsGame['results'];
const at = (from: number, ms = Date.now()): void => {
	needsStore.game = gameAt(8, 1, { results, podium: { from, at: ms } });
};
let stop: () => void = () => undefined;

beforeEach(() => {
	vi.useFakeTimers({ now: FIXTURE_NOW });
	drums.mockReset();
});
afterEach(() => {
	stop();
	needsStore.game = null;
	vi.useRealTimers();
});

it('a press clears the board and plays the drums once; the first place gets its fanfare', () => {
	const onOpen = vi.fn();
	at(4);
	stop = watchPodium(onOpen);
	at(2);
	vi.advanceTimersByTime(5_000);
	expect(onOpen).toHaveBeenCalledOnce();
	expect(drums).toHaveBeenCalledExactlyOnceWith(expect.any(Number), false);
	at(1);
	vi.advanceTimersByTime(300);
	expect(drums).toHaveBeenLastCalledWith(expect.any(Number), true);
});

it('stays quiet on a screen that opens in the middle of the drums', () => {
	at(2);
	stop = watchPodium(vi.fn());
	vi.advanceTimersByTime(5_000);
	expect(drums).not.toHaveBeenCalled();
});
