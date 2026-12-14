// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import m from 'mithril';

vi.mock('@/lib/firebase', () => ({}));
vi.mock('@/lib/i18n', () => ({
	t: (key: string, params?: Record<string, string>) =>
		params ? `${key} ${Object.values(params).join(' ')}` : key,
}));

import { getCard, isComputableCard, listPacks } from '@freedi/simulation-model';
import { EstimatePage } from '../EstimatePage';
import type { EstimatePageAttrs } from '../EstimatePage';
import { ModelPage } from '../ModelPage';
import { PROPOSAL_TEXT, estimateOf } from '@/lib/classroom/__tests__/estimateFixtures';
import { mountSmoke } from '@/views/__tests__/mountSmoke';
import type { Mounted } from '@/views/__tests__/mountSmoke';
import { findMixedKeys } from '@/views/__tests__/keyedLint';

let mounted: Mounted | null = null;

function mount(view: () => m.Children): HTMLElement {
	mounted = mountSmoke(view);
	mounted.redraw();

	return mounted.root;
}

function page(patch: Partial<EstimatePageAttrs> = {}): HTMLElement {
	const attrs: EstimatePageAttrs = {
		surface: 'm',
		mid: 'm1',
		proposalId: 'p1',
		state: 'ready',
		estimate: estimateOf(),
		proposalText: PROPOSAL_TEXT,
		audience: 'author',
		...patch,
	};

	return mount(() => m(EstimatePage, attrs));
}

const text = (root: HTMLElement, selector: string): string =>
	root.querySelector(selector)?.textContent ?? '';

beforeEach(() => {
	vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
	mounted?.unmount();
	mounted = null;
	vi.restoreAllMocks();
});

describe('EstimatePage', () => {
	it('a model estimate: back link first, the framing sentence, every block, and the way to the model', () => {
		const root = page();
		const main = root.querySelector('[data-testid="estimate-page"]');

		expect(main?.firstElementChild?.getAttribute('data-testid')).toBe('estimate-back');
		expect(main?.firstElementChild?.getAttribute('href')).toContain('/m/m1');
		expect(text(root, 'h1')).toContain('estimate.label');
		expect(text(root, '.estimate-page__head .estimate-kind--model')).toBe('estimate.kind.model');
		expect(text(root, '.estimate-page__intro')).toBe('estimate.page.intro_model');
		expect(root.textContent).toContain('estimate.page.understood_mine');
		expect(root.textContent).toContain('300 עד 600 ₪ בשנה');
		expect(root.textContent).toContain('מה זה משנה למשפחה');
		expect(root.textContent).toContain('אם המדינה תעשה זאת');
		expect(root.textContent).toContain('המדינה');
		expect(root.textContent).toContain('estimate.page.assumption');
		expect(root.textContent).toContain('estimate.page.gaps');
		expect(root.querySelector('[data-testid="estimate-to-model"]')?.getAttribute('href')).toContain(
			'/m/m1/model/cost-of-living/vat?from=p1',
		);
		expect(document.activeElement).toBe(root.querySelector('h1'));
	});

	it("a pack's short points are a list, one per line; full sentences stay one paragraph", () => {
		const points = ['מחירי המותגים יורדים', 'גם משפחה שלא שינתה דבר חוסכת'];
		const root = page({
			estimate: estimateOf({
				collective: { title: 'אם רבים יעשו זאת', sentences: points },
				gaps: ['משפט ראשון.', 'משפט שני.'],
			}),
		});
		const items = [...root.querySelectorAll('.model-list__item')].map((li) => li.textContent);

		expect(items).toEqual(points);
		expect(root.textContent).toContain('משפט ראשון. משפט שני.');
	});

	it('a hypothesis says so and offers no model', () => {
		const root = page({ estimate: estimateOf({ kind: 'hypothesis', packId: null, cardId: null }) });

		expect(text(root, '.estimate-page__intro')).toBe('estimate.page.intro_hypothesis');
		expect(text(root, '.estimate-page__head .estimate-kind--hypothesis')).toBe(
			'estimate.kind.hypothesis',
		);
		expect(root.querySelector('[data-testid="estimate-to-model"]')).toBeNull();
	});

	it('a classmate and the teacher read the proposal itself above the restatement', () => {
		const root = page({ audience: 'classmate' });

		expect(root.textContent).toContain(PROPOSAL_TEXT);
		expect(root.textContent).toContain('estimate.page.understood');
		expect(root.textContent).not.toContain('estimate.page.understood_mine');
	});

	it('a dispute gets its own block', () => {
		expect(page().textContent).not.toContain('estimate.page.disputed');
		mounted?.unmount();

		expect(page({ estimate: estimateOf({ disputed: true }) }).textContent).toContain(
			'estimate.page.disputed',
		);
	});

	it('the teacher page has no back link of its own and links to the teacher model page', () => {
		const root = page({ surface: 't', audience: 'teacher' });

		expect(root.querySelector('[data-testid="estimate-back"]')).toBeNull();
		expect(root.querySelector('[data-testid="estimate-to-model"]')?.getAttribute('href')).toContain(
			'/t/m1/model/',
		);
	});

	it('gone: one sentence and the way back, nothing of the estimate', () => {
		const root = page({ state: 'gone', estimate: undefined });

		expect(text(root, '[data-testid="estimate-gone"]')).toBe('estimate.page.gone');
		expect(root.querySelector('[data-testid="estimate-back"]')).not.toBeNull();
		expect(root.querySelector('.estimate-card')).toBeNull();
	});

	it('loading is a labelled skeleton', () => {
		const root = page({ state: 'loading', estimate: undefined });

		expect(root.querySelector('[aria-busy="true"]')?.getAttribute('aria-label')).toBe(
			'estimate.page.loading',
		);
	});

	it('survives moving between its states on one mount, with no mixed keys', () => {
		const states: Partial<EstimatePageAttrs>[] = [
			{ state: 'loading', estimate: undefined },
			{},
			{
				estimate: estimateOf({ kind: 'hypothesis', disputed: true, whoPays: undefined, gaps: [] }),
			},
			{ state: 'gone', estimate: undefined },
		];
		let current = 0;
		const attrsNow = (): EstimatePageAttrs => ({
			surface: 'm',
			mid: 'm1',
			proposalId: 'p1',
			state: 'ready',
			estimate: estimateOf(),
			audience: 'author',
			...states[current],
		});
		mounted = mountSmoke(() => m(EstimatePage, attrsNow()));
		for (current = 0; current < states.length; current++) {
			mounted.redraw();
			expect(findMixedKeys(m(EstimatePage, attrsNow()))).toEqual([]);
		}
	});
});

describe('ModelPage', () => {
	const pack = listPacks()[0];

	it('every card of every pack draws, as a list of labelled parameters and never a table', () => {
		for (const summary of listPacks()) {
			for (const cardId of summary.cardIds) {
				const root = mount(() =>
					m(ModelPage, { surface: 'm', mid: 'm1', packId: summary.id, cardId }),
				);

				expect(root.querySelector('[data-testid="model-page"]')?.getAttribute('data-state')).toBe(
					'ready',
				);
				expect(root.querySelector('table')).toBeNull();
				expect(text(root, '.estimate-page__intro')).toContain(summary.name);
				mounted?.unmount();
				mounted = null;
			}
		}
	});

	it('a computable card shows its formulas and its numbers with their sources', () => {
		const cardId = pack.cardIds.find((id) => {
			const card = getCard(pack.id, id);

			return card !== undefined && card !== null && isComputableCard(card);
		});
		if (!cardId) throw new Error('the pack has no computable card');
		const root = mount(() =>
			m(ModelPage, { surface: 'm', mid: 'm1', packId: pack.id, cardId, from: 'p1' }),
		);

		expect(root.querySelectorAll('[data-testid="model-param"]').length).toBeGreaterThan(0);
		expect(root.querySelector('.model-formula')?.getAttribute('dir')).toBe('ltr');
		expect(root.querySelector('[data-testid="estimate-back"]')?.getAttribute('href')).toContain(
			'/m/m1/estimate/p1',
		);
		expect(text(root, '[data-testid="estimate-back"]')).toContain('estimate.model.back');
	});

	it('opened with no explanation behind it, back goes to the lesson', () => {
		const root = mount(() =>
			m(ModelPage, { surface: 'm', mid: 'm1', packId: pack.id, cardId: pack.cardIds[0] }),
		);

		expect(text(root, '[data-testid="estimate-back"]')).toContain('estimate.back_lesson');
	});

	it('an unknown pack or card says the model was not found', () => {
		const root = mount(() =>
			m(ModelPage, { surface: 'm', mid: 'm1', packId: 'nope', cardId: 'x' }),
		);

		expect(text(root, '[data-testid="model-gone"]')).toBe('estimate.model.gone');
		mounted?.unmount();
		const other = mount(() =>
			m(ModelPage, { surface: 't', mid: 'm1', packId: pack.id, cardId: 'nope' }),
		);

		expect(other.querySelector('[data-testid="model-gone"]')).not.toBeNull();
		expect(other.querySelector('[data-testid="estimate-back"]')).toBeNull();
	});
});
