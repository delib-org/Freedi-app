// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import m from 'mithril';
import type { Statement } from '@freedi/shared-types';

const world = vi.hoisted(() => ({
	main: null as unknown,
	saved: [] as { mainId: string; patch: unknown }[],
	fail: false,
}));

vi.mock('@/lib/firebase', () => ({ db: {}, functions: {} }));
vi.mock('@/lib/sentry', () => ({ captureException: vi.fn() }));
vi.mock('@/lib/i18n', () => ({
	t: (key: string, params?: Record<string, string>) =>
		params ? `${key} ${Object.values(params).join(' ')}` : key,
}));
vi.mock('@/lib/store', async () => {
	const actual = await vi.importActual<typeof import('@/lib/store')>('@/lib/store');

	return {
		...actual,
		getMainStatement: () => world.main,
		setMainStatementSetting: (mainId: string, patch: unknown) => {
			if (world.fail) return Promise.reject(new Error('offline'));
			world.saved.push({ mainId, patch });

			return Promise.resolve();
		},
	};
});
vi.mock('../ConsoleSettings', () => ({ requestSettingsOpen: vi.fn() }));
vi.mock('../LessonMore', () => ({ LESSON_MORE_ID: 'lesson-more' }));

import { listPacks } from '@freedi/simulation-model';
import {
	ConsoleEstimateSettings,
	defaultPackId,
	packLabel,
	shownEstimateSettings,
} from '../ConsoleEstimateSettings';
import { EstimateStatusLine } from '../EstimateStatusLine';
import { requestSettingsOpen } from '../ConsoleSettings';
import { consoleState, resetConsoleState } from '../consoleState';
import { mountSmoke } from '@/views/__tests__/mountSmoke';
import type { Mounted } from '@/views/__tests__/mountSmoke';

const PACK = listPacks()[0];

function lesson(impactEstimate?: object): Statement {
	return { statementId: 'm1', statementSettings: { impactEstimate } } as unknown as Statement;
}

let mounted: Mounted | null = null;

function mount(component: m.Component): HTMLElement {
	mounted = mountSmoke(() => m(component));
	mounted.redraw();

	return mounted.root;
}

const field = <T extends HTMLElement>(root: HTMLElement, id: string): T =>
	root.querySelector(`#estimate-settings-${id}`) as T;

function change(el: HTMLInputElement | HTMLSelectElement, value: boolean | string): void {
	if (typeof value === 'boolean') (el as HTMLInputElement).checked = value;
	else el.value = value;
	el.dispatchEvent(new Event('change', { bubbles: true }));
}

beforeEach(() => {
	world.main = lesson();
	world.saved = [];
	world.fail = false;
	resetConsoleState('m1');
	vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
	mounted?.unmount();
	mounted = null;
	vi.restoreAllMocks();
});

describe('ConsoleEstimateSettings', () => {
	it('off: the switch is off, the pack and the classmates switch are on screen but disabled', () => {
		const root = mount(ConsoleEstimateSettings);
		const on = field<HTMLInputElement>(root, 'on');
		const pack = field<HTMLSelectElement>(root, 'pack');
		const classmates = field<HTMLInputElement>(root, 'classmates');

		expect(root.querySelector('legend')?.textContent).toBe('console.estimate.group');
		expect(on.checked).toBe(false);
		expect(on.disabled).toBe(false);
		expect(pack.disabled).toBe(true);
		expect(classmates.disabled).toBe(true);
		expect(root.textContent).toContain('console.estimate.help');
		expect(root.textContent).toContain('console.estimate.help_from_now');
	});

	it('the packs come from the model package, "no model" is always last, the one pack is preselected', () => {
		const pack = field<HTMLSelectElement>(mount(ConsoleEstimateSettings), 'pack');
		const options = Array.from(pack.options).map((o) => o.textContent);

		expect(options).toEqual([...listPacks().map((p) => p.name), 'console.estimate.pack_none']);
		expect(pack.value).toBe(defaultPackId(listPacks()) ?? '');
	});

	it('turning it on writes the whole setting on the lesson, with the default pack', async () => {
		change(field<HTMLInputElement>(mount(ConsoleEstimateSettings), 'on'), true);
		await vi.waitFor(() => expect(world.saved).toHaveLength(1));

		expect(world.saved[0]).toEqual({
			mainId: 'm1',
			patch: {
				statementSettings: {
					impactEstimate: {
						enabled: true,
						packId: defaultPackId(listPacks()),
						showToClassmates: false,
					},
				},
			},
		});
	});

	it('on: the children are enabled, and each change keeps the other values', async () => {
		world.main = lesson({ enabled: true, packId: PACK.id, showToClassmates: false });
		const root = mount(ConsoleEstimateSettings);
		expect(field<HTMLSelectElement>(root, 'pack').disabled).toBe(false);
		expect(field<HTMLInputElement>(root, 'classmates').disabled).toBe(false);

		change(field<HTMLInputElement>(root, 'classmates'), true);
		await vi.waitFor(() => expect(world.saved).toHaveLength(1));
		expect(world.saved[0].patch).toEqual({
			statementSettings: {
				impactEstimate: { enabled: true, packId: PACK.id, showToClassmates: true },
			},
		});

		await vi.waitFor(() => expect(consoleState.busy.size).toBe(0));
		mounted?.redraw();
		change(field<HTMLSelectElement>(root, 'pack'), '');
		await vi.waitFor(() => expect(world.saved).toHaveLength(2));
		expect(world.saved[1].patch).toEqual({
			statementSettings: {
				impactEstimate: { enabled: true, packId: null, showToClassmates: false },
			},
		});
	});

	it('turning it off keeps the pack and the classmates switch as they were', async () => {
		world.main = lesson({ enabled: true, packId: PACK.id, showToClassmates: true });
		const root = mount(ConsoleEstimateSettings);
		change(field<HTMLInputElement>(root, 'on'), false);
		await vi.waitFor(() => expect(world.saved).toHaveLength(1));

		expect(world.saved[0].patch).toEqual({
			statementSettings: {
				impactEstimate: { enabled: false, packId: PACK.id, showToClassmates: true },
			},
		});
		world.main = lesson({ enabled: false, packId: PACK.id, showToClassmates: true });
		await vi.waitFor(() => expect(consoleState.busy.size).toBe(0));
		mounted?.redraw();
		expect(field<HTMLInputElement>(root, 'classmates').checked).toBe(true);
		expect(field<HTMLInputElement>(root, 'classmates').disabled).toBe(true);
		expect(field<HTMLSelectElement>(root, 'pack').value).toBe(PACK.id);
	});

	it('a failed save is told on the console like any other action', async () => {
		world.fail = true;
		change(field<HTMLInputElement>(mount(ConsoleEstimateSettings), 'on'), true);

		await vi.waitFor(() => expect(consoleState.failure?.label).toBe('console.estimate.group'));
	});

	it('a stored "no model" is not replaced by the default pack', () => {
		expect(
			shownEstimateSettings(lesson({ enabled: true, packId: null }), listPacks()).packId,
		).toBeNull();
		expect(shownEstimateSettings(lesson(), listPacks()).packId).toBe(defaultPackId(listPacks()));
		expect(defaultPackId([])).toBeNull();
		expect(packLabel(null, listPacks())).toBe('console.estimate.pack_none');
		expect(packLabel(PACK.id, listPacks())).toBe(PACK.name);
	});
});

describe('EstimateStatusLine', () => {
	it('is not drawn while the feature is off', () => {
		expect(mount(EstimateStatusLine).innerHTML).toBe('');
	});

	it('names the pack and opens the settings on the estimate group', () => {
		vi.useFakeTimers();
		world.main = lesson({ enabled: true, packId: PACK.id });
		const root = mount(EstimateStatusLine);

		expect(root.querySelector('.estimate-status__text')?.textContent).toBe(
			`console.estimate.status ${PACK.name}`,
		);
		(root.querySelector('[data-testid="estimate-status-change"]') as HTMLButtonElement).click();
		vi.runAllTimers();
		vi.useRealTimers();

		expect(requestSettingsOpen).toHaveBeenCalledWith('estimate');
	});

	it('with no pack it says "no model, hypothesis only"', () => {
		world.main = lesson({ enabled: true, packId: null });

		expect(mount(EstimateStatusLine).textContent).toContain('console.estimate.pack_none');
	});
});
