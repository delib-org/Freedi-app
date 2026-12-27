// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import m from 'mithril';

vi.mock('@/lib/firebase', () => ({}));
vi.mock('@/lib/sentry', () => ({ captureException: vi.fn() }));
vi.mock('@/lib/needs/api', () => ({ classNeedsTeacher: vi.fn(), classNeedsStudent: vi.fn() }));

import type { Statement } from '@freedi/shared-types';
import { gameAt } from '@/lib/needs/__tests__/gameFixture';
import { mountSmoke } from '@/views/__tests__/mountSmoke';
import type { Mounted } from '@/views/__tests__/mountSmoke';
import { StageFrame } from '../StageFrame';
import { JoinPanel, stageChallenge } from '../stages';

describe('the question the class solves, on the stage', () => {
	const main = (introVideos?: unknown): Statement =>
		({ statementId: 'main1', statementSettings: { introVideos } }) as unknown as Statement;

	it('is the title of every step, but where the stage already shows it', () => {
		const { question } = gameAt(1);
		expect(stageChallenge(main(), gameAt(0))).toBeNull();
		expect(stageChallenge(main(), gameAt(1))).toBeNull();
		for (const index of [2, 3, 4, 5, 6, 7, 8]) {
			expect(stageChallenge(main(), gameAt(index))).toBe(question);
		}
	});

	it('stands over the name of the step', () => {
		const mounted = mountSmoke(() => m(StageFrame, { title: 'Needs', challenge: 'Who plays?' }));
		expect(mounted.root.querySelector('h1')!.textContent).toBe('Who plays?');
		expect(mounted.root.querySelector('[data-testid="needs-stage-title"]')!.textContent).toBe(
			'Needs',
		);
		mounted.unmount();
	});
});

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
