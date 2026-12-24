// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import m from 'mithril';

const progress = vi.hoisted(() => ({
	view: null as null | { word: string; slow: boolean; canRetry: boolean },
	retry: vi.fn(),
}));

vi.mock('@/lib/i18n', () => ({ t: (key: string) => key }));
vi.mock('@/lib/entryProgress', () => ({
	currentEntryProgress: () => progress.view,
	retryEntry: progress.retry,
}));

import { mountBootSplash, splashWanted } from '../Splash';

function page(): { boot: HTMLElement; app: HTMLElement } {
	document.body.innerHTML = `
		<div class="boot-splash" id="boot-splash">
			<p class="boot-splash__status"><span id="boot-text">Connecting</span></p>
			<div id="boot-extra"></div>
		</div>
		<div id="app"></div>`;

	return {
		boot: document.getElementById('boot-splash') as HTMLElement,
		app: document.getElementById('app') as HTMLElement,
	};
}

const tick = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

describe('the loading screen is one element', () => {
	beforeEach(() => {
		progress.view = null;
		progress.retry.mockClear();
	});

	afterEach(() => {
		document.body.innerHTML = '';
	});

	it('the HTML and the app draw the same splash: the app has no copy of it', () => {
		const { boot, app } = page();
		mountBootSplash(app);

		expect(document.querySelectorAll('.boot-splash')).toHaveLength(1);
		expect(boot.hidden).toBe(false);
		m.mount(app, { view: () => m('.splash-slot') });
		m.redraw.sync();
		expect(document.querySelectorAll('.boot-splash')).toHaveLength(1);
	});

	it('is wanted while the app is empty or holds the loading marker, not once a real view is there', () => {
		const { app } = page();
		expect(splashWanted(app)).toBe(true);

		app.innerHTML = '<div class="splash-slot"></div>';
		expect(splashWanted(app)).toBe(true);

		app.innerHTML = '<main class="door"></main>';
		expect(splashWanted(app)).toBe(false);
	});

	it('hides when a real view arrives and comes back for a loading marker', async () => {
		const { boot, app } = page();
		mountBootSplash(app);

		app.innerHTML = '<main class="door"></main>';
		await tick();
		expect(boot.hidden).toBe(true);

		app.innerHTML = '<div class="splash-slot"></div>';
		await tick();
		expect(boot.hidden).toBe(false);
	});

	it('writes the stage into the same status element, in words', () => {
		const { app } = page();
		const status = document.querySelector('.boot-splash__status');
		mountBootSplash(app);
		expect(document.getElementById('boot-text')?.textContent).toBe('entry.connecting');

		progress.view = { word: 'entering', slow: false, canRetry: false };
		m.redraw.sync();
		expect(document.getElementById('boot-text')?.textContent).toBe('entry.entering');
		expect(document.querySelector('.boot-splash__status')).toBe(status);

		progress.view = { word: 'preparing', slow: false, canRetry: false };
		m.redraw.sync();
		expect(document.getElementById('boot-text')?.textContent).toBe('entry.preparing');
	});

	it('shows the slow line, then the retry button, and the button restarts', () => {
		const { app } = page();
		mountBootSplash(app);
		const extra = document.getElementById('boot-extra') as HTMLElement;

		expect(extra.textContent).toBe('');
		progress.view = { word: 'entering', slow: true, canRetry: false };
		m.redraw.sync();
		expect(extra.textContent).toContain('entry.slow');
		expect(extra.querySelector('button')).toBeNull();

		progress.view = { word: 'entering', slow: true, canRetry: true };
		m.redraw.sync();
		const button = extra.querySelector('button');
		expect(button?.textContent).toBe('entry.retry');
		button?.click();
		expect(progress.retry).toHaveBeenCalledTimes(1);
	});
});

describe('index.html', () => {
	const html = readFileSync(join(__dirname, '../../../index.html'), 'utf8');

	it('announces the stage words politely, as a live region', () => {
		expect(html).toMatch(/class="boot-splash__status"[^>]*aria-live="polite"/);
		expect(html).toMatch(/id="boot-extra"[^>]*aria-live="polite"/);
	});

	it('keeps the splash outside the app root, so the app never replaces it', () => {
		expect(html).toMatch(/<div class="boot-splash" id="boot-splash">/);
		expect(html).toContain('<div id="app" role="main"></div>');
	});
});
