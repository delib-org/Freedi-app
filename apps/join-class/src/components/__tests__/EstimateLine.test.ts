// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import m from 'mithril';

vi.mock('@/lib/firebase', () => ({}));
vi.mock('@/lib/i18n', () => ({ t: (key: string) => key }));

import { EstimateLine, estimateNote } from '../EstimateLine';
import { estimateViewOf } from '@/lib/classroom/impactEstimate';
import type { EstimateView } from '@/lib/classroom/impactEstimate';
import { estimatePath } from '@/lib/classroom/estimateRoutes';
import {
	ON,
	ON_FOR_CLASS,
	PROPOSAL_TEXT,
	estimateOf,
} from '@/lib/classroom/__tests__/estimateFixtures';
import { mountSmoke } from '@/views/__tests__/mountSmoke';
import type { Mounted } from '@/views/__tests__/mountSmoke';

let mounted: Mounted | null = null;

function draw(view: EstimateView, href = estimatePath('m', 'm1', 'p1')): HTMLElement {
	mounted = mountSmoke(() =>
		m(EstimateLine, { view, href, proposalId: 'p1', describedBy: 'text-p1' }),
	);
	mounted.redraw();

	return mounted.root;
}

const line = (patch = {}): EstimateView => ({ kind: 'line', estimate: estimateOf(patch) });

afterEach(() => {
	mounted?.unmount();
	mounted = null;
});

describe('EstimateLine', () => {
	it('shows the label, the kind in words, both sentences and "why?"', () => {
		const root = draw(line());
		const el = root.querySelector('[data-testid="estimate-line"]');

		expect(el?.querySelector('.estimate-line__label')?.textContent).toBe('estimate.label');
		expect(el?.querySelector('.estimate-line__sentences')?.textContent).toBe(
			'משפחה חוסכת כמה מאות שקלים בשנה. המדינה מאבדת הכנסה ממסים.',
		);
		expect(el?.querySelector('[data-testid="estimate-why"]')?.textContent).toBe('estimate.why');
		expect(el?.getAttribute('aria-label')).toBe('estimate.label, estimate.kind.model');
	});

	it('the chip says "from the model" or "hypothesis", by the estimate\'s kind', () => {
		expect(draw(line()).querySelector('.estimate-kind--model')?.textContent).toBe(
			'estimate.kind.model',
		);
		mounted?.unmount();
		const root = draw(line({ kind: 'hypothesis', packId: null, cardId: null }));

		expect(root.querySelector('.estimate-kind--hypothesis')?.textContent).toBe(
			'estimate.kind.hypothesis',
		);
		expect(root.querySelector('.estimate-kind--model')).toBeNull();
	});

	it('one sentence alone is shown alone', () => {
		const root = draw(line({ lineCollective: '' }));

		expect(root.querySelector('.estimate-line__sentences')?.textContent).toBe(
			'משפחה חוסכת כמה מאות שקלים בשנה.',
		);
	});

	it('"why?" stays on the surface it was drawn on, with its accessible name and description', () => {
		const student = draw(line()).querySelector('[data-testid="estimate-why"]');
		expect(student?.getAttribute('href')).toContain('/m/m1/estimate/p1');
		expect(student?.getAttribute('aria-label')).toBe('estimate.why_aria');
		expect(student?.getAttribute('aria-describedby')).toBe('text-p1');
		mounted?.unmount();
		const teacher = draw(line(), estimatePath('t', 'm1', 'p1')).querySelector(
			'[data-testid="estimate-why"]',
		);

		expect(teacher?.getAttribute('href')).toContain('/t/m1/estimate/p1');
	});

	it('draws nothing at all when there is no line', () => {
		expect(draw({ kind: 'none' }).innerHTML).toBe('');
	});

	it('the failed note has no link and no chip', () => {
		const root = draw({ kind: 'failed' });

		expect(root.querySelector('[data-testid="estimate-failed"]')?.textContent).toBe(
			'console.estimate.failed',
		);
		expect(root.querySelector('a')).toBeNull();
		expect(root.querySelector('.estimate-kind')).toBeNull();
	});
});

describe('estimateNote: nothing for a card to draw unless a line is shown', () => {
	const proposal = { text: PROPOSAL_TEXT, hidden: false };
	const noteFor = (view: EstimateView): unknown =>
		estimateNote({ view, href: '/m/m1/estimate/p1', proposalId: 'p1' });

	it('pending, failed and a changed text give a student nothing', () => {
		const cases = [
			estimateOf({ status: 'pending' }),
			estimateOf({ status: 'failed' }),
			estimateOf({ textKey: 'older' }),
		];
		for (const estimate of cases) {
			const view = estimateViewOf({
				audience: 'author',
				settings: ON_FOR_CLASS,
				estimate,
				proposal,
			});

			expect(noteFor(view)).toBeUndefined();
		}
	});

	it('a classmate gets nothing while the class switch is off', () => {
		const view = estimateViewOf({
			audience: 'classmate',
			settings: ON,
			estimate: estimateOf(),
			proposal,
		});

		expect(noteFor(view)).toBeUndefined();
	});

	it('a shown estimate gives the card a line', () => {
		const view = estimateViewOf({
			audience: 'author',
			settings: ON,
			estimate: estimateOf(),
			proposal,
		});

		expect(noteFor(view)).toBeDefined();
	});
});
