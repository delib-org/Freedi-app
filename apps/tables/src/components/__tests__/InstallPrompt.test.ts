// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import m from 'mithril';

const state = vi.hoisted(() => ({ mode: 'none' as 'none' | 'prompt' | 'ios-hint' }));
const actions = vi.hoisted(() => ({ dismissInstall: vi.fn(), promptInstall: vi.fn() }));

vi.mock('@/lib/installApp', () => ({
	getInstallMode: () => state.mode,
	dismissInstall: actions.dismissInstall,
	promptInstall: actions.promptInstall,
}));
vi.mock('@/lib/i18n', () => ({ t: (key: string) => key }));

import { InstallPrompt } from '../InstallPrompt';

let root: HTMLElement;

beforeEach(() => {
	root = document.createElement('div');
	vi.clearAllMocks();
});

describe('InstallPrompt', () => {
	it('draws nothing when there is nothing to offer', () => {
		state.mode = 'none';
		m.render(root, m(InstallPrompt));

		expect(root.querySelector('.install')).toBeNull();
	});

	it('draws the install button, which asks the browser to install', () => {
		state.mode = 'prompt';
		m.render(root, m(InstallPrompt));
		root.querySelector<HTMLButtonElement>('.install__button')?.click();

		expect(actions.promptInstall).toHaveBeenCalledTimes(1);
		expect(root.querySelector('.install__hint')).toBeNull();
	});

	it('draws the Share hint on iPhone, with no install button', () => {
		state.mode = 'ios-hint';
		m.render(root, m(InstallPrompt));

		expect(root.querySelector('.install__hint')?.textContent).toBe(
			'tableAssignment.install.iosHint',
		);
		expect(root.querySelector('.install__button')).toBeNull();
	});

	it('remembers a dismissal', () => {
		state.mode = 'prompt';
		m.render(root, m(InstallPrompt));
		root.querySelector<HTMLButtonElement>('.install__dismiss')?.click();

		expect(actions.dismissInstall).toHaveBeenCalledTimes(1);
	});
});
