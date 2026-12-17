import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Role } from '@freedi/shared-types';

const mockGetDoc = vi.fn();
const mockUser = vi.fn();

vi.mock('mithril', () => ({ default: { redraw: vi.fn() } }));
vi.mock('../sentry', () => ({ captureException: vi.fn() }));
vi.mock('../firebase', () => ({
	db: {},
	doc: vi.fn((_db: unknown, _col: string, id: string) => ({ _id: id })),
	getDoc: (...args: unknown[]) => mockGetDoc(...args),
}));
vi.mock('../user', () => ({ getUserState: () => ({ user: mockUser() }) }));

import { checkAdminStatus, canEditOption, isAdmin, isAdminRole } from '../admin';
import { captureException } from '../sentry';

/** Subscription docs that exist, keyed by `${uid}--${statementId}`. */
function subscriptions(docs: Record<string, string>): void {
	mockGetDoc.mockImplementation(async (ref: { _id: string }) => ({
		exists: () => ref._id in docs,
		data: () => ({ role: docs[ref._id] }),
	}));
}

beforeEach(() => {
	mockGetDoc.mockReset();
	vi.mocked(captureException).mockClear();
	mockUser.mockReturnValue({ uid: 'u1', isAnonymous: false });
});

describe('delete permission on an answer written by someone else', () => {
	const othersAnswer = { creatorId: 'author', creatorRole: Role.member };

	it('a plain participant cannot delete it', async () => {
		subscriptions({});
		await checkAdminStatus('q1', 'owner', ['main1']);

		expect(isAdmin()).toBe(false);
		expect(canEditOption(othersAnswer)).toBe(false);
	});

	it('a participant can still delete their own answer', async () => {
		subscriptions({});
		await checkAdminStatus('q1', 'owner');

		expect(canEditOption({ creatorId: 'u1' })).toBe(true);
	});

	it('an admin of the question who is not the author can delete it', async () => {
		subscriptions({ 'u1--q1': Role.admin });
		await checkAdminStatus('q1', 'owner');

		expect(canEditOption(othersAnswer)).toBe(true);
	});

	it('an admin of the parent/top statement (as the rules allow) can delete it', async () => {
		subscriptions({ 'u1--main1': Role.creator });
		await checkAdminStatus('q1', 'owner', ['main1', 'main1']);

		expect(isAdmin()).toBe(true);
		expect(canEditOption(othersAnswer)).toBe(true);
	});

	it('a plain member subscription on the parent grants nothing', async () => {
		subscriptions({ 'u1--main1': Role.member });
		await checkAdminStatus('q1', 'owner', ['main1']);

		expect(isAdmin()).toBe(false);
	});
});

describe('the signed-in account changes while the check is running', () => {
	const denied = Object.assign(new Error('Missing or insufficient permissions.'), {
		code: 'permission-denied',
	});

	/** The read for `u1` ends as `settle` says, after the session became `next`. */
	function switchAccountDuringRead(
		next: { uid: string; isAnonymous: boolean } | null,
		settle: () => { exists: () => boolean; data: () => { role: string } },
		docs: Record<string, string> = {},
	): void {
		subscriptions(docs);
		mockGetDoc.mockImplementationOnce(async () => {
			mockUser.mockReturnValue(next);

			return settle();
		});
	}

	const refuse = (): never => {
		throw denied;
	};

	it('checks again for the new account, and reports nothing', async () => {
		switchAccountDuringRead({ uid: 'u2', isAnonymous: false }, refuse, {
			'u2--q1': Role.admin,
		});
		await checkAdminStatus('q1', 'owner');

		expect(isAdmin()).toBe(true);
		expect(captureException).not.toHaveBeenCalled();
	});

	it('does not hand the old account admin rights to the new one', async () => {
		switchAccountDuringRead({ uid: 'u2', isAnonymous: false }, () => ({
			exists: () => true,
			data: () => ({ role: Role.admin }),
		}));
		await checkAdminStatus('q1', 'owner');

		expect(isAdmin()).toBe(false);
	});

	it('ends as a non-admin, unreported, when the person signed out', async () => {
		switchAccountDuringRead(null, refuse);
		await checkAdminStatus('q1', 'owner');

		expect(isAdmin()).toBe(false);
		expect(captureException).not.toHaveBeenCalled();
	});

	it('still reports a refusal when the account stayed the same', async () => {
		mockGetDoc.mockRejectedValueOnce(denied);
		mockGetDoc.mockResolvedValue({ exists: () => false });
		await checkAdminStatus('q1', 'owner');

		expect(isAdmin()).toBe(false);
		expect(captureException).toHaveBeenCalledWith(denied, {
			operation: 'admin.checkAdminStatus',
			questionId: 'q1',
		});
	});

	it('a finished check for a question already left does not touch the current one', async () => {
		subscriptions({ 'u1--q2': Role.admin });
		let refuseOldRead: () => void = () => undefined;
		mockGetDoc.mockImplementationOnce(
			() =>
				new Promise((_resolve, reject) => {
					refuseOldRead = () => reject(denied);
				}),
		);
		const oldCheck = checkAdminStatus('q1', 'owner');
		await checkAdminStatus('q2', 'owner');
		refuseOldRead();
		await oldCheck;

		expect(isAdmin()).toBe(true);
	});
});

describe('isAdminRole', () => {
	it('accepts admin and statement-creator only', () => {
		expect(isAdminRole(Role.admin)).toBe(true);
		expect(isAdminRole('statement-creator')).toBe(true);
		expect(isAdminRole(Role.member)).toBe(false);
		expect(isAdminRole(undefined)).toBe(false);
	});
});
