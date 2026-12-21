import { describe, expect, it, beforeEach } from 'vitest';
import m from 'mithril';
import { t } from '@/lib/i18n';
import { PLAN_KIND, partsOfKind } from '../planKinds';
import {
	MoreOptions,
	type MoreOptionsAttrs,
	type PartId,
	getShownParts,
	setShownParts,
	isMoreOpen,
	partDomId,
	renderIndex,
	renderPart,
	resetPlanParts,
	setMoreOpen,
} from '../planParts';

interface Attrs {
	[key: string]: unknown;
}

function render(attrs: MoreOptionsAttrs): m.Vnode {
	const vnode = { attrs, children: 'inside' } as unknown as m.Vnode<MoreOptionsAttrs>;

	return MoreOptions.view(vnode) as m.Vnode;
}

function toggleOf(vnode: m.Vnode): m.Vnode {
	return (vnode.children as m.Vnode[]).find((c) => c && (c as m.Vnode).tag === 'button') as m.Vnode;
}

describe('MoreOptions', () => {
	beforeEach(() => resetPlanParts());

	it('is a real button, closed by default, with the summary beside it', () => {
		const tree = render({ id: 'talk', summary: '2 min' });
		const toggle = toggleOf(tree);
		const attrs = toggle.attrs as Attrs;

		expect(attrs.type).toBe('button');
		expect(attrs['aria-expanded']).toBe('false');
		expect(attrs['aria-controls']).toBe('plan-more-talk');
		expect(JSON.stringify(toggle)).toContain('2 min');
		expect(JSON.stringify(toggle)).toContain(t('plan.more'));
		const panel = (tree.children as m.Vnode[])[1];

		expect((panel.attrs as Attrs).hidden).toBe(true);
	});

	it('opens when the toggle is pressed, and closes again', () => {
		const attrs = { id: 'sides', summary: '' };
		const toggle = toggleOf(render(attrs));
		(toggle.attrs as { onclick: () => void }).onclick();

		expect(isMoreOpen('sides')).toBe(true);
		const open = render(attrs);

		expect((toggleOf(open).attrs as Attrs)['aria-expanded']).toBe('true');
		expect(((open.children as m.Vnode[])[1].attrs as Attrs).hidden).toBe(false);
		(toggleOf(open).attrs as { onclick: () => void }).onclick();
		expect(isMoreOpen('sides')).toBe(false);
	});

	it('starts every visit closed', () => {
		setMoreOpen('look', true);
		resetPlanParts();

		expect(isMoreOpen('look')).toBe(false);
	});
});

describe('renderPart and renderIndex', () => {
	beforeEach(() => setShownParts(partsOfKind(PLAN_KIND.classic)));

	it('names each part by an h2 and marks it missing or optional in words', () => {
		const part = renderPart('question', 'missing', null);
		const markup = JSON.stringify(part);

		expect(markup).toContain('plan-part-question-title');
		expect(markup).toContain(`1. ${t('plan.part.question')}`);
		expect(markup).toContain(t('plan.part.missing'));
		expect(JSON.stringify(renderPart('sides', 'optional', null))).toContain(
			t('plan.part.optional'),
		);
	});

	it('lists the four parts in order, with "missing" only on the question', () => {
		setShownParts(partsOfKind(PLAN_KIND.classic));
		const withMissing = JSON.stringify(renderIndex(new Set<PartId>(['question'])));
		const without = JSON.stringify(renderIndex(new Set<PartId>()));

		expect(getShownParts()).toEqual(['question', 'sides', 'talk', 'look']);
		getShownParts().forEach((id, i) =>
			expect(withMissing).toContain(`${i + 1} ${t(`plan.part.${id}`)}`),
		);
		expect(withMissing.match(new RegExp(t('plan.part.missing'), 'g'))).toHaveLength(1);
		expect(without).not.toContain(t('plan.part.missing'));
		expect(partDomId('look')).toBe('plan-part-look');
	});
});
