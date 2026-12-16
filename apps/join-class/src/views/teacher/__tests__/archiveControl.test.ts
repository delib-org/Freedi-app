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

	it('moves the focus from the archive button to "Restore", and back again', async () => {
		document.body.appendChild(root);
		root.querySelector<HTMLButtonElement>('[data-action="archive"]')?.focus();
		root.querySelector<HTMLButtonElement>('[data-action="archive"]')?.click();
		await settle();
		expect(document.activeElement?.getAttribute('data-action')).toBe('restore');

		(document.activeElement as HTMLButtonElement).click();
		await settle();
		expect(document.activeElement?.getAttribute('data-action')).toBe('archive');
		root.remove();
	});

	it('announces once: the done line is not a second live region', async () => {
		root.querySelector<HTMLButtonElement>('[data-action="archive"]')?.click();
		await settle();
		const done = root.querySelector('.archive-control__done');
		expect(done).not.toBeNull();
		expect(done?.getAttribute('role')).toBeNull();
		expect(done?.getAttribute('aria-live')).toBeNull();
	});

	it('after Restore the row stays listed until the snapshot catches up', async () => {
		root.querySelector<HTMLButtonElement>('[data-action="archive"]')?.click();
		await settle();
		root.querySelector<HTMLButtonElement>('[data-action="restore"]')?.click();
		await settle();
		// the snapshot still says "archived"
		expect(withArchivedHere([], [{ id: 'l1', removedAt: 9 }]).lessons).toEqual([{ id: 'l1' }]);
		// it caught up; a later archive from elsewhere is shown as it is
		expect(withArchivedHere([], [{ id: 'l1' }]).lessons).toEqual([{ id: 'l1' }]);
		expect(withArchivedHere([], [{ id: 'l1', removedAt: 12 }]).lessons).toEqual([
			{ id: 'l1', removedAt: 12 },
		]);
	});
});
