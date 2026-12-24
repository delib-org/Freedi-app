// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import m from 'mithril';
import type { ClassPlan } from '@freedi/shared-types';
import type { PlanRow } from '@/lib/planTree';

/**
 * "מאיזו תוכנית משחק?" shows a plan with the same cover it has on its card: its AI picture when
 * it has one (Trello uN2nIiDM), the drawn shapes otherwise.
 */

vi.mock('@/lib/firebase', () => ({}));
vi.mock('@/lib/i18n', () => ({ t: (key: string): string => key, getLang: () => 'he' }));
vi.mock('@/lib/sentry', () => ({ captureException: vi.fn() }));
vi.mock('@/lib/user', () => ({ getUserState: () => ({ user: null }) }));
vi.mock('@/lib/classPlans', () => ({ loadGames: vi.fn() }));

const { setPlanCovers } = await import('@/lib/planCovers');
const { openLessonPicker, renderPicker, closeLessonPicker } = await import('../LessonPicker');

function row(planId: string): PlanRow {
	return {
		planId,
		title: planId,
		doc: { planId } as ClassPlan,
		lessons: [],
		lastActivity: 0,
	};
}

describe('the plan picker of "משחקים"', () => {
	it('wears the plan picture where there is one, and the drawn cover where there is none', () => {
		setPlanCovers([{ planId: 'painted', coverUrl: 'https://example.test/cover.webp' }]);
		openLessonPicker({
			rows: [row('painted'), row('drawn')],
			countOf: () => 1,
			kindOf: () => 'needs',
		});
		const root = document.createElement('div');
		m.render(root, renderPicker());

		const cover = (id: string): Element | null =>
			root.querySelector(`[data-id="${id}"] .game-cover`);
		expect(cover('painted')?.querySelector('img')?.getAttribute('src')).toBe(
			'https://example.test/cover.webp',
		);
		expect(cover('drawn')?.querySelector('img')).toBeNull();
		expect(cover('drawn')?.querySelectorAll('.game-cover__shape').length).toBeGreaterThan(0);
		closeLessonPicker();
	});
});
