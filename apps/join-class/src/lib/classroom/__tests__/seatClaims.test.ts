import { beforeEach, describe, expect, it, vi } from 'vitest';
import m from 'mithril';
import type { ClassSeatClaim } from '@freedi/shared-types';

const resolve = vi.hoisted(() => vi.fn());

vi.mock('../../firebase', () => ({
	collection: vi.fn(),
	db: {},
	doc: vi.fn(),
	query: vi.fn(),
	where: vi.fn(),
}));
vi.mock('../../resilientListeners', () => ({ resilientOnSnapshot: vi.fn(() => () => undefined) }));
vi.mock('../api', () => ({ classResolveSeatClaim: resolve }));

const { answerSeatClaim, pendingClaims, seatClaimState } = await import('../seatClaims');

function claim(overrides: Partial<ClassSeatClaim> = {}): ClassSeatClaim {
	return {
		claimId: 'u1--m1',
		mainId: 'm1',
		requesterUid: 'u1',
		fullName: 'Dana Levi',
		seatId: 's1',
		status: 'pending',
		createdAt: 10,
		lastUpdate: 10,
		...overrides,
	};
}

beforeEach(() => {
	resolve.mockReset();
	seatClaimState.failed = false;
	seatClaimState.busy = new Set<string>();
	vi.spyOn(m, 'redraw').mockImplementation(() => undefined);
	vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

describe('pendingClaims', () => {
	it('keeps only the waiting requests, oldest first', () => {
		const list = pendingClaims([
			claim({ claimId: 'b', createdAt: 30 }),
			claim({ claimId: 'x', status: 'approved' }),
			claim({ claimId: 'a', createdAt: 20 }),
			claim({ claimId: 'y', status: 'denied' }),
		]);
		expect(list.map((c) => c.claimId)).toEqual(['a', 'b']);
	});
});

describe('answerSeatClaim', () => {
	it('sends the teacher answer for that requester and lesson', async () => {
		resolve.mockResolvedValue({ status: 'approved' });
		await answerSeatClaim(claim(), true);
		expect(resolve).toHaveBeenCalledWith({ mainId: 'm1', requesterUid: 'u1', approve: true });
		expect(seatClaimState.failed).toBe(false);
		expect(seatClaimState.busy.size).toBe(0);
	});

	it('shows one failure line when the call fails, and frees the buttons', async () => {
		resolve.mockRejectedValue(new Error('offline'));
		await answerSeatClaim(claim(), false);
		expect(seatClaimState.failed).toBe(true);
		expect(seatClaimState.busy.size).toBe(0);
	});
});
