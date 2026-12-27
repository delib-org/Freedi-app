// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import m from 'mithril';
import { mountSmoke } from '@/views/__tests__/mountSmoke';
import type { Mounted } from '@/views/__tests__/mountSmoke';
import { Challenge } from '../Challenge';

/** jsdom has no layout: the text is `height` tall where two lines take 60. */
function layout(height: number): void {
	vi.spyOn(Element.prototype, 'scrollHeight', 'get').mockReturnValue(height);
	vi.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(60);
}

describe('the question the class solves', () => {
	let mounted: Mounted;
	const button = (): HTMLButtonElement | null => mounted.root.querySelector('button');
	const show = (text: () => string): void => {
		mounted = mountSmoke(() => m(Challenge, { text: text() }));
		mounted.redraw();
	};
	afterEach(() => {
		mounted.unmount();
		vi.restoreAllMocks();
	});

	it('is a plain title when it fits', () => {
		layout(60);
		show(() => 'Who plays?');
		expect(mounted.root.querySelector('h1')?.textContent).toBe('Who plays?');
		expect(button()).toBeNull();
	});

	it('opens and closes when it is cut, and closes for another question', () => {
		layout(120);
		let text = 'A long question';
		show(() => text);
		const press = (): void => {
			button()!.click();
			mounted.redraw();
		};
		expect(button()!.getAttribute('aria-expanded')).toBe('false');
		press();
		expect(button()!.getAttribute('aria-expanded')).toBe('true');
		press();
		expect(button()!.getAttribute('aria-expanded')).toBe('false');
		press();
		text = 'Another long question';
		mounted.redraw();
		expect(button()!.getAttribute('aria-expanded')).toBe('false');
	});
});
