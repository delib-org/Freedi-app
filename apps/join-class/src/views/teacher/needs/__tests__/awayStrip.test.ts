// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import m from 'mithril';
import type { ClassAwayMark } from '@freedi/shared-types';

vi.mock('@/lib/firebase', () => ({}));
vi.mock('@/lib/sentry', () => ({ captureException: vi.fn() }));
const store = vi.hoisted(() => ({ awayMarks: { all: null as unknown } }));
vi.mock('@/lib/needs/awayMarks', () => ({ ...store, watchAwayMarks: () => () => undefined }));
vi.mock('@/lib/classroom/consoleHelpers', async (original) => ({
	...(await original<object>()),
	rosterStudents: () => [
		{ uid: 'a', name: 'Ann' },
		{ uid: 'b', name: 'Ben' },
	],
}));

import { classState } from '@/lib/classroom/classState';
import { gameAt } from '@/lib/needs/__tests__/gameFixture';
import { mountSmoke } from '@/views/__tests__/mountSmoke';
import type { Mounted } from '@/views/__tests__/mountSmoke';
import { AwayStrip } from '../AwayStrip';

let mounted: Mounted;
afterEach(() => mounted?.unmount());

describe('who left the game, on the board', () => {
	it('names a student after twenty seconds, and nobody else', () => {
		classState.rosterLoaded = true;
		const mark = (uid: string, ago: number): ClassAwayMark => ({
			mainId: 'main1',
			uid,
			awayAt: Date.now() - ago,
			updatedAt: 1,
		});
		store.awayMarks.all = [mark('a', 30_000), mark('b', 5_000)];
		mounted = mountSmoke(() => m(AwayStrip, { game: gameAt(1, 0) }));
		const strip = mounted.root.querySelector<HTMLElement>('[data-testid="away-strip"]');
		expect(strip?.textContent).toContain('Ann');
		expect(strip?.textContent).not.toContain('Ben');
		store.awayMarks.all = [];
		mounted.redraw();
		expect(strip?.hidden).toBe(true);
	});
});
