import type { CallableRequest } from 'firebase-functions/v2/https';
import { RATE_BUDGETS } from '../../config/rateBudgets';

/**
 * The classroom callables spend a per uid + lesson budget before any read of
 * the lesson; a scope that is not a Firestore id is refused before the counter.
 */

const mockEnforce = jest.fn<Promise<void>, unknown[]>();
jest.mock('../../utils/rateLimit', () => ({
	enforceCallableRateLimit: (...args: unknown[]) => mockEnforce(...args),
}));

import { enforceClassRateLimit } from '../classroomRateLimit';

const request = { data: {}, rawRequest: { headers: {} } } as unknown as CallableRequest<unknown>;

beforeEach(() => {
	mockEnforce.mockReset();
	mockEnforce.mockResolvedValue(undefined);
});

describe('enforceClassRateLimit', () => {
	it('counts the call against the uid in this lesson', async () => {
		await enforceClassRateLimit(request, RATE_BUDGETS.classPostReply, 'u1', 'lesson1', 'mainId');
		expect(mockEnforce).toHaveBeenCalledWith(request, RATE_BUDGETS.classPostReply, 'u1', 'lesson1');
	});

	it.each([[undefined], [''], ['a/b'], [42]])('refuses scope %p before the counter', async (id) => {
		await expect(
			enforceClassRateLimit(request, RATE_BUDGETS.classPostReply, 'u1', id, 'mainId'),
		).rejects.toMatchObject({ code: 'invalid-argument' });
		expect(mockEnforce).not.toHaveBeenCalled();
	});

	it('passes a refusal on', async () => {
		mockEnforce.mockRejectedValue(
			Object.assign(new Error('limit'), { code: 'resource-exhausted' }),
		);
		await expect(
			enforceClassRateLimit(request, RATE_BUDGETS.classTableStep, 'u1', 'm--1', 'tableId'),
		).rejects.toMatchObject({ code: 'resource-exhausted' });
	});
});

describe('classroom budgets', () => {
	it.each([
		'classPostProposal',
		'classEditProposal',
		'classPostReply',
		'classSupportBySide',
		'classRegistrationSupport',
		'classTableStep',
	] as const)('%s has a per-uid budget and no global ceiling or IP budget', (name) => {
		const budget = RATE_BUDGETS[name];
		expect(budget.perUidPerHour).toBeGreaterThan(0);
		expect('globalPerDay' in budget).toBe(false);
		expect('perIpPerHour' in budget).toBe(false);
	});

	it('leaves room for a support screen refreshing every 10 s on two screens', () => {
		const perHourPerScreen = (60 * 60) / 10;
		expect(RATE_BUDGETS.classSupportBySide.perUidPerHour).toBeGreaterThanOrEqual(
			2 * perHourPerScreen,
		);
	});
});
