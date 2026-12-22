// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import m from 'mithril';
import { textBody } from '@freedi/shared-types';
import type { NeedsResults } from '@freedi/shared-types';

vi.mock('@/lib/firebase', () => ({ db: {}, doc: vi.fn() }));
vi.mock('@/lib/sentry', () => ({ captureException: vi.fn() }));
vi.mock('@/lib/needs/api', () => ({ classNeedsStudent: vi.fn(), classNeedsTeacher: vi.fn() }));

import { gameAt } from '@/lib/needs/__tests__/gameFixture';
import { needsStore } from '@/lib/needs/gameListeners';
import { mountSmoke } from '@/views/__tests__/mountSmoke';
import type { Mounted } from '@/views/__tests__/mountSmoke';
import { WinningChoice } from '../WinningChoice';

const results: NeedsResults = {
	basis: 'comparison',
	order: [
		{ tableId: 't1', place: 1, score: 1, cover: 0.666 },
		{ tableId: 't2', place: 2, score: 0, cover: 1 },
	],
	winnerIds: ['t1'],
	winners: [{ tableId: 't1', body: textBody('Take turns on the field') }],
	champions: {},
	goal: { share: 0.8, best: 1, reached: true },
	computedAt: 1,
	needsVersion: 1,
};

let mounted: Mounted;
const show = (change?: Partial<NeedsResults>, mainId = 'main1'): string => {
	needsStore.game = gameAt(8, 1, change ? { results: { ...results, ...change } } : {});
	mounted = mountSmoke(() => m(WinningChoice, { mainId }));

	return mounted.root.textContent ?? '';
};
afterEach(() => {
	mounted.unmount();
	needsStore.game = null;
});

describe('the end of a needs game', () => {
	it('shows what the class chose and how much of its needs that answers', () => {
		const text = show({});
		expect(text).toContain('Take turns on the field');
		expect(text).toContain('67%');
		expect(text).not.toContain('100%');
	});

	it('shows nothing without a winner, before the results, or for another game', () => {
		expect(show({ winners: [], winnerIds: [] })).toBe('');
		mounted.unmount();
		expect(show({ winners: undefined })).toBe('');
		mounted.unmount();
		expect(show()).toBe('');
		mounted.unmount();
		expect(show({}, 'other')).toBe('');
	});
});
