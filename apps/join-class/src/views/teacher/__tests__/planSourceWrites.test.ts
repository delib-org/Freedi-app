import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ClassGame, ClassGameSnapshot } from '@freedi/shared-types';

const update = vi.hoisted(() => vi.fn());
vi.mock('@/lib/store', () => ({ getMainStatement: () => null, getSubQuestions: () => [] }));
vi.mock('@/lib/classPlans', () => ({ updateGameSnapshot: update }));

import { needsSnapshot } from '@/lib/classroom/needsSnapshotEdit';
import { editGame, getGame, setGame } from '../planSource';

const claims =
	(a: string, b: string) =>
	(snapshot: ClassGameSnapshot): ClassGameSnapshot => ({ ...snapshot, sideClaims: { a, b } });

describe('two edits of a game, one right after the other', () => {
	let stored: ClassGameSnapshot;

	beforeEach(() => {
		stored = needsSnapshot();
		setGame({ gameId: 'g', planId: 'p', snapshot: stored } as ClassGame);
		update.mockReset();
	});

	it('are written in order, even when the first is the slower', async () => {
		const waits = [20, 0];
		update.mockImplementation(async (_p: string, _g: string, edit: ReturnType<typeof claims>) => {
			await new Promise((done) => setTimeout(done, waits.shift()));
			stored = edit(stored);

			return stored;
		});
		await Promise.all([editGame(claims('A', '')), editGame(claims('A', 'B'))]);
		expect(stored.sideClaims).toEqual({ a: 'A', b: 'B' });
	});

	it('leave the screen on what the server has when both fail', async () => {
		update.mockRejectedValue(new Error('offline'));
		await Promise.allSettled([editGame(claims('A', '')), editGame(claims('A', 'B'))]);
		expect(getGame()?.snapshot).toEqual(stored);
	});

	it('keep the later one on the screen when only the first fails', async () => {
		update.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(stored);
		const first = editGame(claims('A', '')).catch(() => undefined);
		const second = editGame((snapshot) => ({ ...snapshot, sideNames: { a: 'X', b: 'Y' } }));
		await first;
		expect(getGame()?.snapshot.sideNames).toEqual({ a: 'X', b: 'Y' });
		expect(getGame()?.snapshot.sideClaims).toEqual(stored.sideClaims);
		await second;
	});

	it('stay on the screen when the doc is read back between them', async () => {
		update.mockImplementation(async (_p: string, _g: string, edit: ReturnType<typeof claims>) => {
			stored = edit(stored);
			setGame({ gameId: 'g', planId: 'p', snapshot: stored } as ClassGame);

			return stored;
		});
		const first = editGame(claims('A', ''));
		const second = editGame(claims('A', 'B'));
		await first;
		expect(getGame()?.snapshot.sideClaims).toEqual({ a: 'A', b: 'B' });
		await second;
		expect(getGame()?.snapshot).toEqual(stored);
	});

	it('do not stop each other when one fails', async () => {
		update.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(undefined);
		const first = editGame(claims('A', ''));
		const second = editGame(claims('A', 'B'));
		await expect(first).rejects.toThrow('offline');
		await expect(second).resolves.toBeUndefined();
	});
});
