// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import m from 'mithril';

const app = vi.hoisted(() => ({
	appVersionState: { outdated: false, refresh: 'idle' },
	checkAppVersion: vi.fn(),
	refreshApp: vi.fn(),
}));
vi.mock('@/lib/appVersion', () => app);
vi.mock('@/lib/i18n', () => ({ t: (key: string) => key }));

import { ScreenUnavailable } from '../ScreenUnavailable';

function draw(outdated: boolean, refresh = 'idle') {
	Object.assign(app.appVersionState, { outdated, refresh });
	const root = document.createElement('div');
	m.render(root, m(ScreenUnavailable));

	return {
		title: root.querySelector('h1[role="alert"]')?.textContent,
		button: root.querySelector('button') as HTMLButtonElement,
	};
}

describe('ScreenUnavailable', () => {
	beforeEach(() => vi.clearAllMocks());

	it('asks at once whether a newer version is out', () => {
		draw(false);
		expect(app.checkAppVersion).toHaveBeenCalledWith({ now: true });
	});

	it('offers a refresh when one is out, and never refreshes by itself', () => {
		const { title, button } = draw(true);
		expect([title, button.textContent]).toEqual(['app.update', 'app.refresh']);
		expect(app.refreshApp).not.toHaveBeenCalled();
		button.click();
		expect(app.refreshApp).toHaveBeenCalledOnce();
	});

	it('speaks of the connection otherwise', () => {
		for (const { title, button } of [draw(false), draw(true, 'offline')]) {
			expect([title, button.textContent]).toEqual(['lesson.code.offline', 'entry.retry']);
		}
	});

	it('is busy while refreshing', () => {
		expect(draw(true, 'refreshing').button.disabled).toBe(true);
	});
});
