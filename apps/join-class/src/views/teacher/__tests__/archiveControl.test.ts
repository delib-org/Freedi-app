// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import m from 'mithril';

vi.mock('@/lib/i18n', () => ({
	t: (key: string, params?: Record<string, unknown>): string =>
		params ? `${key}|${JSON.stringify(params)}` : key,
	getLang: () => 'he',
}));
vi.mock('@/lib/sentry', () => ({ captureException: vi.fn() }));
const removal = vi.hoisted(() => ({ applyRemoval: vi.fn(() => Promise.resolve()) }));
vi.mock('@/lib/removal', () => removal);

import { renderArchive, resetArchiveState, withArchivedHere } from '../ArchiveControl';

const settle = async (): Promise<void> => {
	await new Promise((r) => setTimeout(r, 0));
	m.redraw.sync();
};

let root: HTMLElement;

beforeEach(() => {
	resetArchiveState();
	removal.applyRemoval.mockClear();
	root = document.createElement('div');
	m.mount(root, { view: () => renderArchive({ kind: 'lesson', mainId: 'l1' }, 'Lesson') });
});

describe('archive on a row', () => {
	it('one tap archives; the row stays as a done line whose Restore undoes it', async () => {
		(root.querySelector('[data-action="archive"]') as HTMLButtonElement).click();
		await settle();
		expect(removal.applyRemoval).toHaveBeenCalledWith({ kind: 'lesson', mainId: 'l1' }, true);
		expect(root.textContent).toContain('teacher.archive.done');

		// the library now says "archived", but this screen still draws the row as its done line
		const shown = withArchivedHere(
			[{ planId: 'p1', removedAt: 5 }],
			[
				{ id: 'l1', removedAt: 9 },
				{ id: 'l2', removedAt: 9 },
			],
		);
		expect(shown.lessons).toEqual([{ id: 'l1' }, { id: 'l2', removedAt: 9 }]);
		expect(shown.plans).toEqual([{ planId: 'p1', removedAt: 5 }]);

		(root.querySelector('[data-action="restore"]') as HTMLButtonElement).click();
		await settle();
		expect(removal.applyRemoval).toHaveBeenLastCalledWith({ kind: 'lesson', mainId: 'l1' }, false);
		expect(root.querySelector('[data-action="archive"]')).not.toBeNull();
	});
});
