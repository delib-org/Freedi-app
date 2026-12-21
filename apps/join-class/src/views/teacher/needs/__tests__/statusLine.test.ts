import { describe, expect, it, vi } from 'vitest';
import type { RosterSubscription } from '@/lib/classroom/rosterPrivacy';

vi.mock('@/lib/firebase', () => ({}));
vi.mock('@/lib/sentry', () => ({ captureException: vi.fn() }));

import { countClass, statusText } from '../statusLine';
import { gameAt } from '@/lib/needs/__tests__/gameFixture';

const sub = (userId: string, change: Partial<RosterSubscription> = {}): RosterSubscription =>
	({ userId, role: 'member', user: { displayName: userId }, ...change }) as RosterSubscription;

describe('countClass', () => {
	it('counts students only: in, ready, and that they chose', () => {
		const roster = [
			sub('teacher', { role: 'admin', needsReadyAt: 1 } as Partial<RosterSubscription>),
			sub('a', { needsReadyAt: 1, sidePickedAt: 2 }),
			sub('b', { needsReadyAt: 1, tableId: 'main1--1' }),
			sub('c'),
		];
		expect(countClass(roster)).toEqual({ joined: 3, ready: 2, chosen: 1, seated: 1 });
	});

	it('shows no number before the class was read', () => {
		expect(statusText(gameAt(0), null)).toBe('…');
	});
});
