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

/** Subscription docs that exist, keyed by `${uid}--${statementId}`. */
function subscriptions(docs: Record<string, string>): void {
	mockGetDoc.mockImplementation(async (ref: { _id: string }) => ({
		exists: () => ref._id in docs,
		data: () => ({ role: docs[ref._id] }),
	}));
}

beforeEach(() => {
	mockGetDoc.mockReset();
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

describe('isAdminRole', () => {
	it('accepts admin and statement-creator only', () => {
		expect(isAdminRole(Role.admin)).toBe(true);
		expect(isAdminRole('statement-creator')).toBe(true);
		expect(isAdminRole(Role.member)).toBe(false);
		expect(isAdminRole(undefined)).toBe(false);
	});
});
