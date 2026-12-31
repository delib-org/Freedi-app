import { PlatformApp } from '@freedi/shared-types';

jest.mock('firebase-functions/v2/https', () => ({
	onCall: (_options: unknown, handler: unknown) => handler,
	HttpsError: class HttpsError extends Error {
		constructor(
			public code: string,
			message: string,
		) {
			super(message);
		}
	},
}));
jest.mock('../../db', () => ({ db: {} }));
jest.mock('../../utils/httpAuth', () => ({ isSystemAdmin: async (uid: string) => uid === 'boss' }));
jest.mock('../../utils/errorHandling', () => ({ logError: jest.fn() }));
const mockRead = jest.fn();
jest.mock('../readActivity', () => ({ readActivity: (...args: unknown[]) => mockRead(...args) }));

jest.mock('../appOpens', () => ({ readAppOpens: async () => [] }));

import { getPlatformActivity } from '../fn_getPlatformActivity';

const call = getPlatformActivity as unknown as (request: unknown) => Promise<unknown>;
const ask = (uid: string | null, days: unknown) =>
	call({ auth: uid ? { uid } : null, data: { days } });

const reading = {
	events: [{ app: PlatformApp.sign, groupId: 'g', personId: 'p', at: 1 }],
	groupDetails: new Map([['g', { title: 'G', kind: 'statement', homeApp: PlatformApp.sign }]]),
	isPartial: false,
};

describe('getPlatformActivity', () => {
	beforeEach(() => mockRead.mockReset().mockResolvedValue(reading));

	it('refuses everyone but a system admin, before reading anything', async () => {
		await expect(ask(null, 7)).rejects.toMatchObject({ code: 'unauthenticated' });
		await expect(ask('user', 7)).rejects.toMatchObject({ code: 'permission-denied' });
		expect(mockRead).not.toHaveBeenCalled();
	});

	it('accepts only the offered periods', async () => {
		await expect(ask('boss', 365)).rejects.toMatchObject({ code: 'invalid-argument' });
		await expect(ask('boss', undefined)).rejects.toMatchObject({ code: 'invalid-argument' });
	});

	it('does not keep a failed reading', async () => {
		mockRead.mockRejectedValueOnce(new Error('down'));
		await expect(ask('boss', 30)).rejects.toMatchObject({ code: 'internal' });
		await expect(ask('boss', 30)).resolves.toMatchObject({ days: 30, totalGroups: 1 });
	});

	it('answers from memory for a few minutes', async () => {
		await ask('boss', 1);
		await ask('boss', 1);
		expect(mockRead).toHaveBeenCalledTimes(1);
	});
});
