// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const setDoc = vi.hoisted(() => vi.fn());
vi.mock('@/lib/firebase', () => ({
	db: {},
	doc: (_db: unknown, collection: string, id: string) => `${collection}/${id}`,
	setDoc,
}));
vi.mock('@/lib/sentry', () => ({ captureException: vi.fn() }));
vi.mock('@/lib/user', () => ({ getUserState: () => ({ user: { uid: 'me' } }) }));

import { captureException } from '@/lib/sentry';
import { AWAY_WRITES_MAX, startAwayMarks } from '../awayMark';
import { needsStore } from '../gameListeners';
import { compareGameAt, gameAt } from './gameFixture';

let marks: ReturnType<typeof startAwayMarks>;
const see = (state: 'hidden' | 'visible'): void => {
	Object.defineProperty(document, 'visibilityState', { configurable: true, value: state });
	document.dispatchEvent(new Event('visibilitychange'));
};

beforeEach(() => {
	localStorage.clear();
	setDoc.mockReset().mockResolvedValue(undefined);
	needsStore.game = gameAt(7, 3, { mainId: `m${Math.random()}` });
	marks = startAwayMarks(needsStore.game.mainId);
});
afterEach(() => {
	marks.stop();
	needsStore.game = null;
});

describe('the mark of a phone that left', () => {
	it('writes once when hidden and once when seen again', () => {
		const mainId = needsStore.game?.mainId;
		see('visible');
		see('hidden');
		see('hidden');
		see('visible');
		expect(setDoc).toHaveBeenCalledTimes(2);
		expect(setDoc.mock.calls[0]).toEqual([
			`classAwayMarks/${mainId}--me`,
			{ mainId, uid: 'me', awayAt: expect.any(Number), updatedAt: expect.any(Number) },
		]);
		expect(setDoc.mock.calls[1][1]).not.toHaveProperty('awayAt');
	});

	it('stops at its cap, and never stays on "away"', () => {
		for (let i = 0; i < AWAY_WRITES_MAX; i++) {
			see('hidden');
			see('visible');
		}
		expect(setDoc).toHaveBeenCalledTimes(AWAY_WRITES_MAX);
		expect(setDoc.mock.lastCall?.[1]).not.toHaveProperty('awayAt');
	});

	it('writes nothing in a game without the check, or one that is over', () => {
		const { mainId } = needsStore.game!;
		needsStore.game = compareGameAt(7, 1, { mainId });
		see('hidden');
		needsStore.game = gameAt(7, 3, { mainId, status: 'ended' });
		see('hidden');
		expect(setDoc).not.toHaveBeenCalled();
	});

	it('takes back a mark left by a killed tab, once the game is there', () => {
		const mainId = 'killed';
		localStorage.setItem(`needsAway:${mainId}`, JSON.stringify({ writes: 1, away: true }));
		see('visible');
		marks.stop();
		needsStore.game = null;
		marks = startAwayMarks(mainId);
		expect(setDoc).not.toHaveBeenCalled();
		needsStore.game = gameAt(7, 3, { mainId });
		marks.sync();
		marks.sync();
		expect(setDoc).toHaveBeenCalledTimes(1);
		expect(setDoc.mock.lastCall?.[1]).not.toHaveProperty('awayAt');
	});

	it('clears again when the game is live again after a refused return', async () => {
		const { mainId } = needsStore.game!;
		see('visible');
		marks.sync();
		see('hidden');
		setDoc.mockRejectedValueOnce(new Error('paused'));
		see('visible');
		await new Promise((resolve) => setTimeout(resolve, 0));
		needsStore.game = gameAt(7, 3, { mainId, status: 'ended' });
		marks.sync();
		needsStore.game = gameAt(7, 3, { mainId });
		marks.sync();
		expect(setDoc).toHaveBeenCalledTimes(3);
		expect(setDoc.mock.lastCall?.[1]).not.toHaveProperty('awayAt');
	});

	it('reports a refused write and goes on', async () => {
		setDoc.mockRejectedValue(new Error('no'));
		see('hidden');
		await Promise.resolve();
		await Promise.resolve();
		expect(captureException).toHaveBeenCalled();
	});
});
