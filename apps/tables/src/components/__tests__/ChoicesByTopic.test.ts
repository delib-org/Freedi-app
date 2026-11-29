// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import m from 'mithril';
import type { TablesChoicesResponse } from '@freedi/shared-types';
import { makeTopic } from '../../__tests__/fixtures';

const choices = vi.hoisted(() => vi.fn());

vi.mock('@/lib/tableAssignment/client', () => ({ tablesApi: { choices } }));
vi.mock('@/lib/i18n', async () => {
	const { default: en } = await import('@/lib/locales/en');
	const fill = (key: string, params: Record<string, string | number> = {}): string =>
		Object.entries(params).reduce(
			(text, [name, value]) => text.split(`{{${name}}}`).join(String(value)),
			en[key] ?? key,
		);

	return { t: fill, tPlural: (key: string, count: number) => fill(`${key}.other`, { count }) };
});

import { ChoicesByTopic } from '../ChoicesByTopic';

const MIN_REGISTRANTS = 5;
const topics = [makeTopic('a', 0), makeTopic('b', 1)];
let root: HTMLElement;

async function draw(response: TablesChoicesResponse): Promise<void> {
	choices.mockResolvedValue(response);
	m.render(root, m(ChoicesByTopic, { sessionId: 's1', topics, registered: 4 }));
	await vi.waitFor(() => {
		expect(root.querySelector('.demand__placeholders')).toBeNull();
	});
}

beforeEach(() => {
	root = document.createElement('div');
	vi.spyOn(m, 'redraw').mockImplementation(() => {
		m.render(root, m(ChoicesByTopic, { sessionId: 's1', topics, registered: 4 }));
	});
});

afterEach(() => {
	vi.restoreAllMocks();
	choices.mockReset();
});

describe('ChoicesByTopic below the threshold', () => {
	it('shows one line with the number of people needed, and no table', async () => {
		await draw({ belowThreshold: true, minRegistrants: MIN_REGISTRANTS });

		expect(root.querySelector('table')).toBeNull();
		expect(root.querySelector('.demand__rest')).toBeNull();
		expect(root.querySelector('.demand__empty')?.textContent).toBe(
			'Counts appear once 5 people have registered',
		);
		expect(root.textContent).not.toContain('{{n}}');
	});

	it('shows the counts table once the server sends numbers', async () => {
		await draw({
			topics: [
				{ topicId: 'a', ranked: [2, 1, 0], total: 3 },
				{ topicId: 'b', ranked: [1, 1, 0], total: 2 },
			],
			noPreference: 0,
		});

		expect(root.querySelector('table')).not.toBeNull();
	});
});
