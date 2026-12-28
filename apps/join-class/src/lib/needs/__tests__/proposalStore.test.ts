import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ClassTable } from '@freedi/shared-types';
import { gameAt } from './gameFixture';

const { updateDoc, captureException, classState, needsStore } = vi.hoisted(() => ({
	updateDoc: vi.fn(),
	captureException: vi.fn(),
	classState: { table: null as unknown },
	needsStore: { game: null as unknown },
}));

vi.mock('../../firebase', () => ({ db: {}, doc: vi.fn(), updateDoc }));
vi.mock('../../sentry', () => ({ captureException }));
vi.mock('../../user', () => ({ getUserState: () => ({ user: { uid: 'me' } }) }));
vi.mock('../../classroom/serverClock', () => ({ serverNow: () => 1 }));
vi.mock('../../classroom/classState', () => ({ classState }));
vi.mock('../gameListeners', () => ({ needsStore }));
vi.mock('../api', () => ({ classNeedsStudent: vi.fn() }));

import { saveDraft } from '../proposalStore';

const LATER_MS = 10_000;
const refused = Object.assign(new Error('Missing or insufficient permissions.'), {
	code: 'permission-denied',
});
const tableOf = (writerUid: string): Partial<ClassTable> => ({ tableId: 't1', writerUid });
const save = (): Promise<void> => saveDraft({ mainId: 'm', tableId: 't1' }, 'text', []);

describe('a refused draft (FREEDI-APP-3S)', () => {
	beforeEach(() => {
		vi.useFakeTimers();
		vi.clearAllMocks();
		updateDoc.mockRejectedValue(refused);
		classState.table = tableOf('me');
		needsStore.game = gameAt(0);
	});
	afterEach(() => vi.useRealTimers());

	it.each([
		['the class moved on', () => (needsStore.game = gameAt(1, 0, { seq: 2 }))],
		['the pen passed on', () => (classState.table = tableOf('other'))],
		['the student left the game', () => (needsStore.game = null)],
	])('is not reported when %s meanwhile, and still fails for the caller', async (_why, change) => {
		await expect(save()).rejects.toBe(refused);
		change();
		vi.advanceTimersByTime(LATER_MS);

		expect(captureException).not.toHaveBeenCalled();
	});

	it('is reported when the student still holds the pen: the rules refuse what they should take', async () => {
		await expect(save()).rejects.toBe(refused);
		vi.advanceTimersByTime(LATER_MS);

		expect(captureException).toHaveBeenCalledWith(refused, {
			operation: 'needs.saveDraft',
			mainId: 'm',
		});
	});

	it('any other failure is reported at once', async () => {
		updateDoc.mockRejectedValue(new Error('broken'));
		await expect(save()).rejects.toThrow();

		expect(captureException).toHaveBeenCalledTimes(1);
	});
});
