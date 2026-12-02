import { beforeEach, describe, expect, it, vi } from 'vitest';
import m from 'mithril';
import type { Statement } from '@freedi/shared-types';

const store = vi.hoisted(() => ({
	main: { statementId: 'main-1', votingSettings: { threshold: 0.6 } } as unknown as Statement,
}));

vi.mock('@/lib/i18n', () => ({ t: (key: string) => key }));
vi.mock('@/lib/store', () => ({
	getMainStatement: () => store.main,
	getSubQuestions: () => [],
	setMainStatementSetting: vi.fn(),
	setSettingOnQuestions: vi.fn(),
}));
vi.mock('@/lib/lessonCore', () => ({ getChallengeQuestion: () => null }));
vi.mock('@/lib/sentry', () => ({ captureException: vi.fn() }));

import { readLessonGate, resetGateDraft, writeLessonGate } from '@/lib/classroom/gateControl';
import { ConsoleGateSetting } from '../ConsoleGateSetting';
import { GatePanel } from '../GatePanel';

interface Found {
	id?: string;
	value?: string;
	testid?: string;
}

function inputsOf(node: unknown, found: Found[] = []): Found[] {
	if (Array.isArray(node)) node.forEach((child) => inputsOf(child, found));
	else if (typeof node === 'object' && node !== null) {
		const v = node as { tag?: unknown; attrs?: Record<string, unknown> | null; children?: unknown };
		if (v.tag === 'input' && v.attrs?.type === 'range') {
			found.push({
				id: v.attrs.id as string,
				value: v.attrs.value as string,
				testid: v.attrs['data-testid'] as string,
			});
		}
		if (typeof v.tag === 'object' && v.tag !== null && 'view' in v.tag) {
			const view = (v.tag as m.Component).view as (n: unknown) => unknown;
			inputsOf(view.call(v.tag, { attrs: v.attrs ?? {}, children: v.children, state: {} }), found);
		}
		inputsOf(v.children, found);
	}

	return found;
}

function boardInput(): Found[] {
	const view = GatePanel.view as unknown as (v: { attrs: object }) => unknown;

	return inputsOf(view({ attrs: { rows: [], gate: readLessonGate(), onGate: writeLessonGate } }));
}

function settingsInput(): Found[] {
	return inputsOf(m(ConsoleGateSetting));
}

describe('the two gate sliders', () => {
	beforeEach(() => {
		vi.stubGlobal('window', { setTimeout: () => 1, clearTimeout: () => undefined });
		resetGateDraft();
	});

	it('have their own ids so both can be on the page', () => {
		expect(boardInput()[0]).toMatchObject({ id: 'gate-slider', testid: 'gate-slider' });
		expect(settingsInput()[0]).toMatchObject({
			id: 'gate-slider-settings',
			testid: 'gate-slider-settings',
		});
	});

	it('show the stored gate, and the dragged value on both at once', () => {
		expect(boardInput()[0].value).toBe('0.6');
		expect(settingsInput()[0].value).toBe('0.6');
		writeLessonGate(0.85);
		expect(boardInput()[0].value).toBe('0.85');
		expect(settingsInput()[0].value).toBe('0.85');
	});
});
