// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import m from 'mithril';
import type { Statement } from '@freedi/shared-types';

vi.mock('@/lib/firebase', () => ({}));
vi.mock('@/lib/sentry', () => ({ captureException: vi.fn() }));
vi.mock('@/lib/needs/api', () => ({
	classNeedsTeacher: vi.fn(),
	classNeedsStage: vi.fn(),
	classNeedsStudent: vi.fn(),
}));

import { classState } from '@/lib/classroom/classState';
import type { RosterSubscription } from '@/lib/classroom/rosterPrivacy';
import { t } from '@/lib/i18n';
import { gameAt } from '@/lib/needs/__tests__/gameFixture';
import { mountSmoke } from '@/views/__tests__/mountSmoke';
import type { Mounted } from '@/views/__tests__/mountSmoke';
import { stageOf } from '../stages';
import { StillWorking, WAITED_SHOWN } from '../StillWorking';

const names = (count: number) =>
	Array.from({ length: count }, (_, n) => ({ key: `u${n}`, name: `Name ${n}` }));

describe('who the class still waits for', () => {
	let mounted: Mounted;
	const listed = (): number => mounted.root.querySelectorAll('li').length;
	const more = (): HTMLButtonElement | null =>
		mounted.root.querySelector('[data-testid="waited-more"]');
	const show = (count: number): void => {
		const waited = names(count);
		mounted = mountSmoke(() => m(StillWorking, { waited, doneKey: 'needs.stage.all_wrote' }));
	};
	afterEach(() => {
		mounted.unmount();
		classState.rosterLoaded = false;
		classState.roster = [];
	});

	it('shows a few of a whole class and the rest on a tap', () => {
		show(31);
		expect(listed()).toBe(WAITED_SHOWN);
		expect(more()?.textContent).toBe(`+${31 - WAITED_SHOWN}`);
		more()?.click();
		mounted.redraw();
		expect(listed()).toBe(31);
		expect(more()?.getAttribute('aria-expanded')).toBe('true');
	});

	it('shows everyone rather than one hidden name, and says when nobody is left', () => {
		show(WAITED_SHOWN + 1);
		expect(listed()).toBe(WAITED_SHOWN + 1);
		expect(more()).toBeNull();
		mounted.unmount();
		show(0);
		expect(mounted.root.textContent).toBe(t('needs.stage.all_wrote'));
	});

	it('names at the side step who did not choose, and never what was chosen', () => {
		classState.rosterLoaded = true;
		classState.roster = ['dana', 'omer'].map(
			(uid) =>
				({
					userId: uid,
					user: { displayName: `Name ${uid}` },
					sidePickedAt: uid === 'dana' ? 1 : undefined,
					needsReadyAt: 1,
				}) as unknown as RosterSubscription,
		);
		const game = gameAt(2);
		const main = { statementId: 'main1', statementSettings: {} } as unknown as Statement;
		mounted = mountSmoke(() =>
			m(stageOf(game), {
				main,
				game,
				counts: null,
				joinUrl: '',
				code: undefined,
				onGroup: vi.fn(),
			}),
		);
		const waited = mounted.root.querySelector('[data-testid="needs-not-yet"]');
		expect(waited?.textContent).toContain('Name omer');
		expect(waited?.textContent).not.toContain('Name dana');
	});
});
