import { describe, expect, it, vi } from 'vitest';
import type { RosterSubscription } from '@/lib/classroom/rosterPrivacy';

vi.mock('@/lib/firebase', () => ({}));
vi.mock('@/lib/sentry', () => ({ captureException: vi.fn() }));

import { countClass, statusText } from '../statusLine';
import { t } from '@/lib/i18n';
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
		expect(countClass(roster, { sent: 2, picked: null, comparing: null })).toEqual({
			joined: 3,
			ready: 2,
			chosen: 1,
			seated: 1,
			sent: 2,
			picked: null,
			comparing: null,
		});
	});

	it('shows no number before the class was read', () => {
		expect(statusText(gameAt(0), null)).toBe('…');
	});

	it('tells how steps 5 and 6 go, and never a name', () => {
		const counts = {
			joined: 28,
			ready: 0,
			chosen: 0,
			seated: 0,
			sent: 12,
			picked: null,
			comparing: null,
		};
		expect(statusText(gameAt(4, 1), counts)).toBe(t('needs.status.sent', { n: 28, k: 12 }));
		expect(statusText(gameAt(5, 0), counts)).toBe(t('needs.mix.running'));
		const failed = (rawCount: number) =>
			statusText(
				gameAt(5, 0, {
					work: { key: 'k', status: 'failed', startedAt: 1, attempt: 1 },
					mix: { status: 'failed', rawCount, attempt: 2 },
				}),
				counts,
			);
		expect(failed(4)).toBe(t('needs.mix.failed'));
		expect(failed(0)).toBe(t('needs.mix.nobody'));
		expect(statusText(gameAt(5, 2), counts)).toBe(t('needs.status.pick', { n: 28, k: '…' }));
		expect(statusText(gameAt(5, 2), { ...counts, picked: 9 })).toBe(
			t('needs.status.pick', { n: 28, k: 9 }),
		);
	});
});
