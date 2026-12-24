// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import m from 'mithril';

vi.mock('@/lib/firebase', () => ({}));
vi.mock('@/lib/sentry', () => ({ captureException: vi.fn() }));
vi.mock('@/lib/needs/api', () => ({ classNeedsTeacher: vi.fn(), classNeedsStudent: vi.fn() }));

import { mountSmoke } from '@/views/__tests__/mountSmoke';
import type { Mounted } from '@/views/__tests__/mountSmoke';
import { StageFrame } from '../StageFrame';
import { JoinPanel } from '../stages';

describe('the small code on the stage', () => {
	let mounted: Mounted;
	afterEach(() => mounted.unmount());

	it('opens the large code with the class code and the address, and closes it', () => {
		let large = false;
		mounted = mountSmoke(() =>
			m(
				StageFrame,
				{ title: 'x', lateUrl: 'https://a.test/m/1', largeQr: large, onQr: () => (large = !large) },
				large ? m(JoinPanel, { joinUrl: 'https://a.test/m/1', code: '123456', large }) : null,
			),
		);
		const press = (): void => {
			mounted.root.querySelector<HTMLElement>('[data-testid="needs-late"]')!.click();
			mounted.redraw();
		};
		const panel = (): Element | null => mounted.root.querySelector('[data-testid="needs-join"]');
		expect(panel()).toBeNull();
		press();
		expect(panel()!.textContent).toContain('class.wizcol.com');
		expect(panel()!.textContent).toContain('123456');
		press();
		expect(panel()).toBeNull();
	});
});
