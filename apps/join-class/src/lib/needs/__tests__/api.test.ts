import { beforeEach, describe, expect, it, vi } from 'vitest';

const { callable, captureException } = vi.hoisted(() => ({
	callable: vi.fn(),
	captureException: vi.fn(),
}));

vi.mock('../../firebase', () => ({ functions: {}, httpsCallable: () => callable }));
vi.mock('../../sentry', () => ({ captureException }));

import { classNeedsStudent, classNeedsTeacher } from '../api';

const notFound = Object.assign(new Error('Game not found'), { code: 'functions/not-found' });

describe('a needs game call for a game that was deleted', () => {
	beforeEach(() => vi.clearAllMocks());

	it.each([
		['phone', classNeedsStudent],
		['teacher', classNeedsTeacher],
	])('is not reported when the %s only says the time is up (FREEDI-APP-44)', async (_who, ask) => {
		callable.mockRejectedValue(notFound);

		await expect(ask({ action: 'nudge', mainId: 'm', expectedSeq: 1 })).rejects.toBe(notFound);
		expect(captureException).not.toHaveBeenCalled();
	});

	it('is reported for anything a student does, and for a nudge that fails otherwise', async () => {
		callable.mockRejectedValueOnce(notFound);
		await expect(
			classNeedsStudent({ action: 'sendNeed', mainId: 'm', text: 'x' }),
		).rejects.toThrow();
		callable.mockRejectedValueOnce(new Error('internal'));
		await expect(
			classNeedsStudent({ action: 'nudge', mainId: 'm', expectedSeq: 1 }),
		).rejects.toThrow();

		expect(captureException).toHaveBeenCalledTimes(2);
	});
});
