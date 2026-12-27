// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import m from 'mithril';

const h = vi.hoisted(() => ({ tableSize: 3, commitRules: vi.fn() }));

vi.mock('@/lib/i18n', () => ({ t: (key: string): string => key, getLang: () => 'he' }));
vi.mock('@/lib/firebase', () => ({}));
vi.mock('../../planFields', () => ({ fieldError: () => null }));
vi.mock('../../planNeedsSettings', () => ({
	RULES_KEY: 'rules',
	commitRules: h.commitRules,
	rulesShown: () => ({
		tableSize: h.tableSize,
		proposalMaxWords: 40,
		penSeconds: 60,
		goalShare: 0.8,
	}),
}));

import { renderRulesFields } from '../rulesFields';

const root = document.createElement('div');
const sizeSelect = (): HTMLSelectElement => {
	m.render(root, renderRulesFields());

	return root.querySelector('#rules-group-size') as HTMLSelectElement;
};
const offered = (): number[] => [...sizeSelect().options].map((option) => Number(option.value));

beforeEach(() => {
	h.tableSize = 3;
	h.commitRules.mockClear();
});

describe('how many students are in a group', () => {
	it('is 2 to 10', () => {
		expect(offered()).toEqual([2, 3, 4, 5, 6, 7, 8, 9, 10]);
	});

	it('keeps a larger number that an older plan already has', () => {
		h.tableSize = 12;
		expect(offered()).toEqual([2, 3, 4, 5, 6, 7, 8, 9, 10, 12]);
	});

	it('saves pairs when 2 is chosen', () => {
		const select = sizeSelect();
		select.value = '2';
		select.dispatchEvent(new Event('change', { bubbles: true }));

		expect(h.commitRules).toHaveBeenCalledWith({ tableSize: 2 });
	});
});
