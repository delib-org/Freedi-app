import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockGetDoc = vi.fn();
const userState: { user: { uid: string; isAnonymous: boolean } | null } = {
	user: { uid: 'u1', isAnonymous: true },
};

vi.mock('mithril', () => ({ default: { redraw: vi.fn() } }));
vi.mock('../firebase', () => ({
	db: {},
	doc: (_db: unknown, col: string, id: string) => ({ col, id }),
	getDoc: (...args: unknown[]) => mockGetDoc(...args),
}));
vi.mock('../user', () => ({ getUserState: () => userState }));

import { checkAdminStatus, isAdmin, probeAdminSubscription } from '../admin';

describe('the admin subscription probe (S4)', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		userState.user = { uid: 'u1', isAnonymous: true };
	});

	it('reads only the subscription of this user on this question', async () => {
		mockGetDoc.mockResolvedValue({ exists: () => true, data: () => ({ role: 'admin' }) });

		await expect(probeAdminSubscription('q1')).resolves.toBe(true);
		expect(mockGetDoc.mock.calls[0][0]).toMatchObject({ id: 'u1--q1' });
	});

	it('is false for a member, for no subscription and for a failed read', async () => {
		mockGetDoc.mockResolvedValueOnce({ exists: () => true, data: () => ({ role: 'member' }) });
		await expect(probeAdminSubscription('q1')).resolves.toBe(false);

		mockGetDoc.mockResolvedValueOnce({ exists: () => false });
		await expect(probeAdminSubscription('q1')).resolves.toBe(false);

		mockGetDoc.mockRejectedValueOnce(new Error('offline'));
		await expect(probeAdminSubscription('q1')).resolves.toBe(false);
	});

	it('is false with nobody signed in, without reading', async () => {
		userState.user = null;

		await expect(probeAdminSubscription('q1')).resolves.toBe(false);
		expect(mockGetDoc).not.toHaveBeenCalled();
	});

	it('checkAdminStatus uses a probe that was started earlier instead of reading again', async () => {
		await checkAdminStatus('q1', 'someone-else', Promise.resolve(true));

		expect(isAdmin()).toBe(true);
		expect(mockGetDoc).not.toHaveBeenCalled();
	});

	it('the creator is an admin without any read', async () => {
		await checkAdminStatus('q1', 'u1', Promise.resolve(false));

		expect(isAdmin()).toBe(true);
	});

	it('a student whose probe says no is not an admin', async () => {
		await checkAdminStatus('q1', 'someone-else', Promise.resolve(false));

		expect(isAdmin()).toBe(false);
	});
});
