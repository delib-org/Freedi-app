// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import m from 'mithril';
import type { Statement } from '@freedi/shared-types';

vi.mock('@/lib/firebase', () => ({}));
vi.mock('@/lib/sentry', () => ({ captureException: vi.fn() }));
vi.mock('@/lib/needs/readiness', () => ({ markPhoneReady: vi.fn() }));
const setMySide = vi.hoisted(() => vi.fn<(mainId: string, side: number) => Promise<void>>());
vi.mock('@/lib/classroom/studentWrites', () => ({ setMySide, ensureMemberSubscription: vi.fn() }));

import { t } from '@/lib/i18n';
import { gameAt } from '@/lib/needs/__tests__/gameFixture';
import { needsStore } from '@/lib/needs/gameListeners';
import { markPhoneReady } from '@/lib/needs/readiness';
import { mountSmoke } from '@/views/__tests__/mountSmoke';
import type { Mounted } from '@/views/__tests__/mountSmoke';
import { NeedsStage } from '../NeedsStage';

const main = { statementId: 'main1', statementSettings: {} } as unknown as Statement;

describe('a phone in a needs game', () => {
	let mounted: Mounted;
	const text = (): string => mounted.root.textContent ?? '';
	const find = (selector: string): HTMLElement | null => mounted.root.querySelector(selector);

	beforeEach(() => {
		vi.mocked(markPhoneReady).mockClear();
		setMySide.mockReset().mockResolvedValue();
		Object.assign(needsStore, {
			mainId: 'main1',
			game: null,
			live: false,
			waitingSince: Date.now(),
		});
		mounted = mountSmoke(() => m(NeedsStage, { main }));
	});
	afterEach(() => mounted.unmount());

	it('loads the later screens while it waits, then says it is ready, once', async () => {
		needsStore.game = gameAt(0);
		// It really loads the screens, which takes a busy computer more than the usual second.
		await vi.waitFor(() => expect(text()).toContain(t('needs.wait.ready')), { timeout: 4_000 });
		expect(markPhoneReady).toHaveBeenCalledExactlyOnceWith('main1');
	});

	it('says that the network is slow, and goes on drawing the last known step', () => {
		Object.assign(needsStore, { game: gameAt(1), waitingSince: Date.now() - 5_000 });
		mounted.redraw();
		expect(text()).toContain(t('needs.net.slow'));
		expect(text()).toContain(t('needs.look_up'));
		needsStore.live = true;
		mounted.redraw();
		expect(text()).not.toContain(t('needs.net.slow'));
	});

	it('takes the reader to the new step, and leaves alone who is in the middle of something', async () => {
		await vi.waitFor(() => expect(markPhoneReady).toHaveBeenCalled());
		const show = (index: number): void => {
			needsStore.game = gameAt(index, 0, { seq: index + 1 });
			mounted.redraw();
		};
		show(1);
		(document.activeElement as HTMLElement).blur();
		show(2);
		expect(document.activeElement).toBe(find('.frame__instruction'));
		const button = document.body.appendChild(document.createElement('button'));
		button.focus();
		show(1);
		expect(document.activeElement).toBe(button);
		button.remove();
	});

	it('follows the class from step to step, to one it has no screen for yet', async () => {
		await vi.waitFor(() => expect(markPhoneReady).toHaveBeenCalled());
		for (const index of [0, 1, 2, 3, 4, 8, 2]) {
			needsStore.game = gameAt(index, 0, { seq: index + 1 });
			mounted.redraw();
			expect(find('.frame__step-of')?.textContent).toContain(
				t('lesson.step_of', { n: index + 1, total: 9 }),
			);
		}
	});

	it('titles every step with the question the class solves, once the game began', async () => {
		await vi.waitFor(() => expect(markPhoneReady).toHaveBeenCalled());
		const title = (): string | undefined =>
			find('[data-testid="needs-challenge"]')?.textContent ?? undefined;
		needsStore.game = gameAt(0);
		mounted.redraw();
		expect(title()).toBeUndefined();
		for (const index of [1, 2, 3, 4, 5, 6, 7, 8]) {
			needsStore.game = gameAt(index, 0, { seq: index + 1 });
			mounted.redraw();
			expect(title()).toBe('How should we share the field?');
		}
	});

	it('a moved slider saves by itself, on one of five stops', async () => {
		await vi.waitFor(() => expect(markPhoneReady).toHaveBeenCalled());
		needsStore.game = gameAt(2);
		mounted.redraw();
		const slider = find('input[type="range"]') as HTMLInputElement;
		expect(slider.step).toBe('25');
		slider.value = '75';
		slider.dispatchEvent(new Event('input'));
		await vi.waitFor(() => expect(setMySide).toHaveBeenCalledExactlyOnceWith('main1', 75));
		mounted.redraw();
		expect(find('[data-testid="needs-side-state"]')?.textContent).toBe(t('needs.side.saved'));
	});
});
