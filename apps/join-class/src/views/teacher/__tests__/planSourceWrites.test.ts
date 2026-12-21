import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ClassGame, ClassGameSnapshot } from '@freedi/shared-types';

const update = vi.hoisted(() => vi.fn());
vi.mock('@/lib/store', () => ({ getMainStatement: () => null, getSubQuestions: () => [] }));
vi.mock('@/lib/classPlans', () => ({ updateGameSnapshot: update }));

import { needsSnapshot } from '@/lib/classroom/needsSnapshotEdit';
import { editGame, setGame } from '../planSource';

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
		});
		await Promise.all([editGame(claims('A', '')), editGame(claims('A', 'B'))]);
		expect(stored.sideClaims).toEqual({ a: 'A', b: 'B' });
	});

	it('do not stop each other when one fails', async () => {
		update.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(undefined);
		const first = editGame(claims('A', ''));
		const second = editGame(claims('A', 'B'));
		await expect(first).rejects.toThrow('offline');
		await expect(second).resolves.toBeUndefined();
	});
});
