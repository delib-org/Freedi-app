// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import m from 'mithril';

vi.mock('@/lib/sentry', () => ({ captureException: vi.fn() }));
const refreshApp = vi.hoisted(() => vi.fn());
vi.mock('@/lib/appVersion', () => ({
	APP_VERSION: '27.12.26-14:05',
	appVersionState: { outdated: false, refresh: 'idle' },
	refreshApp,
}));

import { appVersionState } from '@/lib/appVersion';
import { t } from '@/lib/i18n';
import { mountSmoke } from '@/views/__tests__/mountSmoke';
import type { Mounted } from '@/views/__tests__/mountSmoke';
import { UpdateLine, VersionLabel } from '../UpdateLine';

describe('the line about a new version', () => {
	let mounted: Mounted;
	afterEach(() => {
		mounted.unmount();
		Object.assign(appVersionState, { outdated: false, refresh: 'idle' });
	});

	it('shows only on an old screen, and its button refreshes', () => {
		mounted = mountSmoke(() => m(UpdateLine));
		expect(mounted.root.textContent).toBe('');
		appVersionState.outdated = true;
		mounted.redraw();
		expect(mounted.root.textContent).toContain(t('app.update'));
		mounted.root.querySelector('button')!.click();
		expect(refreshApp).toHaveBeenCalledOnce();
		appVersionState.refresh = 'offline';
		mounted.redraw();
		expect(mounted.root.textContent).toContain(t('lesson.code.offline'));
	});

	it('says which version this is', () => {
		mounted = mountSmoke(() => m(VersionLabel));
		expect(mounted.root.textContent).toContain('27.12.26-14:05');
	});
});
