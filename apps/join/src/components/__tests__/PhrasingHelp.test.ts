import { describe, it, expect, vi } from 'vitest';
import m from 'mithril';

vi.mock('@/lib/i18n', () => ({ t: (key: string): string => key }));

import { PhrasingHelp, type PhrasingApplyMode } from '../PhrasingHelp';
import type { PhrasingController } from '@/lib/phrasing/phrasingController';
import {
	initialPhrasingState,
	type PhrasingDraft,
	type PhrasingState,
} from '@/lib/phrasing/phrasingState';

type Node = m.Vnode | m.Children | null | undefined;

function findAll(node: Node, pred: (vn: m.Vnode) => boolean, out: m.Vnode[] = []): m.Vnode[] {
	if (!node || typeof node !== 'object') return out;
	if (Array.isArray(node)) {
		node.forEach((child) => findAll(child as Node, pred, out));

		return out;
	}
	const vn = node as m.Vnode;
	if (pred(vn)) out.push(vn);
	findAll(vn.children as Node, pred, out);

	return out;
}

type TestAttrs = { 'data-testid'?: string; disabled?: boolean; onclick?: () => void };

function byTestId(tree: Node, id: string): m.Vnode<TestAttrs> | undefined {
	return findAll(tree, (vn) => (vn.attrs as TestAttrs | null)?.['data-testid'] === id)[0] as
		| m.Vnode<TestAttrs>
		| undefined;
}

function textOf(tree: Node): string {
	return findAll(tree, (vn) => vn.tag === '#')
		.map((vn) => String(vn.children))
		.join(' ');
}

const original: PhrasingDraft = { title: 'ban cars NOW', description: '' };
const proposal: PhrasingDraft = { title: 'Close the centre to cars', description: 'On weekends' };

function fakeController(state: Partial<PhrasingState>, canAsk = true): PhrasingController {
	return {
		getState: () => ({ ...initialPhrasingState, ...state }),
		canAsk: vi.fn(() => canAsk),
		ask: vi.fn(),
		cancel: vi.fn(),
		closeProposal: vi.fn(),
		textEdited: vi.fn(),
		dispose: vi.fn(),
	};
}

function render(
	controller: PhrasingController,
	overrides: {
		isOffered?: boolean;
		onApply?: (w: PhrasingDraft, mode: PhrasingApplyMode) => void;
	} = {},
): Node {
	const vnode = m(PhrasingHelp, {
		controller,
		text: 'ban cars NOW',
		parentTitle: 'What should the city do?',
		isOffered: overrides.isOffered ?? true,
		onApply: overrides.onApply ?? vi.fn(),
	});

	return PhrasingHelp.view?.call(PhrasingHelp, vnode as never) as Node;
}

describe('PhrasingHelp', () => {
	it('shows the entry point and asks with the text and the question', () => {
		const controller = fakeController({});
		const ask = byTestId(render(controller), 'phrasing-ask');
		expect(ask?.attrs.disabled).toBe(false);

		ask?.attrs.onclick?.();
		expect(controller.ask).toHaveBeenCalledWith('ban cars NOW', 'What should the city do?');
	});

	it('disables the entry point until there is enough text', () => {
		const ask = byTestId(render(fakeController({}, false)), 'phrasing-ask');
		expect(ask?.attrs.disabled).toBe(true);
	});

	it('renders nothing when the host turned the help off', () => {
		expect(render(fakeController({}), { isOffered: false })).toBeNull();
	});

	it('still shows a proposal already made when the host turns it off', () => {
		const tree = render(fakeController({ status: 'proposal', original, proposal }), {
			isOffered: false,
		});
		expect(byTestId(tree, 'phrasing-proposal')).toBeDefined();
	});

	it('shows the wait with a cancel', () => {
		const controller = fakeController({ status: 'loading', original });
		const tree = render(controller);
		expect(textOf(tree)).toContain('phrasing.loading');

		byTestId(tree, 'phrasing-cancel')?.attrs.onclick?.();
		expect(controller.cancel).toHaveBeenCalled();
	});

	it('shows both wordings and applies the proposal on "use" and "edit"', () => {
		const controller = fakeController({ status: 'proposal', original, proposal });
		const onApply = vi.fn();
		const tree = render(controller, { onApply });
		const text = textOf(tree);
		expect(text).toContain(original.title);
		expect(text).toContain(proposal.title);
		expect(text).toContain(proposal.description);

		byTestId(tree, 'phrasing-use')?.attrs.onclick?.();
		expect(onApply).toHaveBeenLastCalledWith(proposal, 'use');
		byTestId(tree, 'phrasing-edit')?.attrs.onclick?.();
		expect(onApply).toHaveBeenLastCalledWith(proposal, 'edit');
		expect(controller.closeProposal).toHaveBeenCalledTimes(2);
	});

	it('"keep" closes the proposal without applying it', () => {
		const controller = fakeController({ status: 'proposal', original, proposal });
		const onApply = vi.fn();
		byTestId(render(controller, { onApply }), 'phrasing-keep')?.attrs.onclick?.();
		expect(onApply).not.toHaveBeenCalled();
		expect(controller.closeProposal).toHaveBeenCalledTimes(1);
	});

	it('shows the "already clear" note with the entry point', () => {
		const tree = render(fakeController({ status: 'same' }));
		expect(byTestId(tree, 'phrasing-same')).toBeDefined();
		expect(byTestId(tree, 'phrasing-ask')).toBeDefined();
	});

	it('shows the error with "try again"', () => {
		const controller = fakeController({ status: 'error' });
		const tree = render(controller);
		expect(textOf(tree)).toContain('phrasing.error');

		byTestId(tree, 'phrasing-retry')?.attrs.onclick?.();
		expect(controller.ask).toHaveBeenCalled();
	});

	it('shows the unavailable note and no entry point', () => {
		const tree = render(fakeController({ status: 'unavailable' }));
		expect(byTestId(tree, 'phrasing-unavailable')).toBeDefined();
		expect(byTestId(tree, 'phrasing-ask')).toBeUndefined();
	});
});
