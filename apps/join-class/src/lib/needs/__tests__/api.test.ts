import { beforeEach, describe, expect, it, vi } from 'vitest';

const { callable, captureException, httpsCallable } = vi.hoisted(() => ({
	callable: vi.fn(),
	captureException: vi.fn(),
	httpsCallable: vi.fn(),
}));

vi.mock('../../firebase', () => ({ functions: {}, httpsCallable }));
vi.mock('../../sentry', () => ({ captureException }));

import { classNeedsRateSet, classNeedsStudent, classNeedsTeacher } from '../api';

const notFound = Object.assign(new Error('Game not found'), { code: 'functions/not-found' });

describe('a needs game call for a game that was deleted', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		httpsCallable.mockReturnValue(callable);
	});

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

describe('how long a phone waits for an answer (FREEDI-APP-4A, 4B)', () => {
	const at = { mainId: 'm', tableId: 't' };
	const waited = (): number | undefined => httpsCallable.mock.calls[0][2]?.timeout;

	beforeEach(() => {
		vi.clearAllMocks();
		httpsCallable.mockReturnValue(callable);
		callable.mockResolvedValue({ data: { ok: true } });
	});

	it('gives up on a lost answer soon after a tap, so the next try can start', async () => {
		await classNeedsStudent({ action: 'rate', mainId: 'm', key: 'k', value: 1 });
		expect(waited()).toBe(15_000);
	});

	it('does the same when it asks for proposals to rate', async () => {
		await classNeedsRateSet('m');
		expect(waited()).toBe(15_000);
	});

	it.each([
		{ action: 'sendNeed', mainId: 'm', text: 'x' },
		{ action: 'askOwnQuestion', ...at, round: 0, text: 'x' },
		{ action: 'check', ...at, body: { kind: 'text', text: 'x' } },
		{ action: 'send', ...at, body: { kind: 'text', text: 'x' } },
		{ action: 'comment', mainId: 'm', key: 'k', text: 'x' },
	] as unknown as Parameters<typeof classNeedsStudent>[0][])(
		'leaves $action its full time: the text is read first',
		async (request) => {
			await classNeedsStudent(request);
			expect(waited()).toBeUndefined();
		},
	);

	it('says in the report which action was lost', async () => {
		callable.mockRejectedValue(new Error('deadline-exceeded'));
		await expect(classNeedsRateSet('m')).rejects.toThrow();

		expect(captureException).toHaveBeenCalledWith(expect.any(Error), {
			operation: 'classroom.classNeedsStudent',
			action: 'rateSet',
		});
	});
});
