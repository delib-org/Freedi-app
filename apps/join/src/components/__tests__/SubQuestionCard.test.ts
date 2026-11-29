import { describe, it, expect, vi, beforeEach } from 'vitest';
import m from 'mithril';
import type { Statement } from '@freedi/shared-types';

vi.mock('@/lib/store', () => ({
	updateQuestionTitle: vi.fn(),
	setSubQuestionHidden: vi.fn(),
	readQuestionTitle: vi.fn(),
	saveQuestionTitleStrict: vi.fn(),
}));
vi.mock('@/lib/logError', () => ({ logError: vi.fn() }));
vi.mock('@/lib/i18n', () => ({ t: (key: string): string => key }));

import { SubQuestionCard } from '../SubQuestionCard';
import { isTitleEditing } from '../EditableTitle';
import type { DragReorder } from '@/lib/dragReorder';

const routeSet = vi.fn();

const reorder = {
	isDragging: (): boolean => false,
	isDropTarget: (): boolean => false,
	cardAttrs: (): Record<string, unknown> => ({}),
} as unknown as DragReorder;

const question = { statementId: 'q1', statement: 'Sub question', hide: false } as Statement;

type Node = m.Vnode | m.Children | null | undefined;

function classOf(vn: m.Vnode): string {
	const attrs = (vn.attrs ?? {}) as { className?: string; class?: string };

	return `${attrs.className ?? ''} ${attrs.class ?? ''}`;
}

function findAll(node: Node, pred: (vn: m.Vnode) => boolean, out: m.Vnode[] = []): m.Vnode[] {
	if (!node || typeof node !== 'object') return out;
	if (Array.isArray(node)) {
		node.forEach((c) => findAll(c as Node, pred, out));

		return out;
	}
	const vn = node as m.Vnode;
	if (pred(vn)) out.push(vn);
	if (typeof vn.tag === 'object' && 'view' in vn.tag) {
		// Expand a component vnode the way Mithril would on render.
		const rendered = (vn.tag.view as (v: m.Vnode) => Node).call(vn.tag, vn);
		findAll(rendered, pred, out);

		return out;
	}
	findAll(vn.children as Node, pred, out);

	return out;
}

function renderCard(): m.Vnode {
	const vnode = {
		attrs: {
			question,
			mainId: 'main1',
			admin: true,
			canNavigate: true,
			currentIds: ['q1'],
			reorder,
			onDelete: vi.fn(),
		},
	} as unknown as m.Vnode<never>;

	return (SubQuestionCard.view as unknown as (v: m.Vnode<never>) => m.Vnode)(vnode);
}

function fakeClick(target: Element | null, ...cls: string[]): MouseEvent {
	return {
		target: { closest: (sel: string) => (cls.some((c) => sel.includes(c)) ? target : null) },
		stopPropagation: vi.fn(),
	} as unknown as MouseEvent;
}

describe('SubQuestionCard admin tap behaviour', () => {
	beforeEach(() => {
		routeSet.mockClear();
		(m.route as unknown as { set: typeof routeSet }).set = routeSet;
	});

	it('opens the sub-question when the title is tapped', () => {
		const card = renderCard();
		const title = findAll(card, (vn) => classOf(vn).includes('main-hub__question-title'))[0];
		const attrs = (title.attrs ?? {}) as { onclick?: unknown; role?: string };
		expect(attrs.onclick).toBeUndefined();
		expect(attrs.role).toBeUndefined();

		(card.attrs as { onclick: (e: MouseEvent) => void }).onclick(fakeClick(null));
		expect(routeSet).toHaveBeenCalledWith('/m/main1/q/q1');
		expect(isTitleEditing('q1')).toBe(false);
	});

	it('pencil starts editing without navigating', () => {
		const card = renderCard();
		const pencil = findAll(card, (vn) => classOf(vn).includes('main-hub__question-card-edit'))[0];
		expect(classOf(pencil)).toContain('main-hub__question-card-control');
		expect((pencil.attrs as { 'aria-label': string })['aria-label']).toBe('mainHub.editTitle.aria');

		const e = fakeClick(null);
		(pencil.attrs as { onclick: (e: MouseEvent) => void }).onclick(e);
		expect(e.stopPropagation).toHaveBeenCalled();
		expect(routeSet).not.toHaveBeenCalled();
		expect(isTitleEditing('q1')).toBe(true);

		// While editing: the editor is an input and the pencil is gone.
		const editing = renderCard();
		expect(findAll(editing, (vn) => vn.tag === 'input')).toHaveLength(1);
		expect(
			findAll(editing, (vn) => classOf(vn).includes('main-hub__question-card-edit')),
		).toHaveLength(0);
	});

	it('clicks and keys inside the editor do not reach the card', () => {
		const input = findAll(renderCard(), (vn) => vn.tag === 'input')[0];
		const attrs = input.attrs as {
			onclick: (e: MouseEvent) => void;
			onkeydown: (e: KeyboardEvent) => void;
		};
		const click = fakeClick(null);
		attrs.onclick(click);
		expect(click.stopPropagation).toHaveBeenCalled();
		const key = {
			key: 'a',
			stopPropagation: vi.fn(),
			preventDefault: vi.fn(),
		} as unknown as KeyboardEvent;
		attrs.onkeydown(key);
		expect(key.stopPropagation).toHaveBeenCalled();
		expect(routeSet).not.toHaveBeenCalled();
	});

	it('ignores Enter pressed on a control inside the card', () => {
		const card = renderCard();
		const onkeydown = (card.attrs as { onkeydown: (e: KeyboardEvent) => void }).onkeydown;
		const child = {};
		onkeydown({
			key: 'Enter',
			target: child,
			currentTarget: {},
			preventDefault: vi.fn(),
		} as unknown as KeyboardEvent);
		expect(routeSet).not.toHaveBeenCalled();
		const self = {};
		onkeydown({
			key: 'Enter',
			target: self,
			currentTarget: self,
			preventDefault: vi.fn(),
		} as unknown as KeyboardEvent);
		expect(routeSet).toHaveBeenCalledWith('/m/main1/q/q1');
	});
});
