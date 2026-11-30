import { describe, expect, it, vi } from 'vitest';
import m from 'mithril';
import type { GateRow } from '@/lib/classroom/consoleHelpers';
import { draw as drawVnode } from '../../__tests__/vnodeText';

vi.mock('@/lib/i18n', () => ({
	t: (key: string, params?: Record<string, unknown>) =>
		params ? `${key}(${Object.values(params).join(',')})` : key,
}));

import { GatePanel } from '../GatePanel';

function row(id: string, consensus: number, gate: number): GateRow {
	const passed = consensus >= gate;

	return {
		id,
		text: `proposal ${id}`,
		consensus,
		passed,
		gap: passed ? 0 : Math.round((gate - consensus) * 100) / 100,
	};
}

function draw(
	rows: GateRow[],
	gate: number,
	onGate?: (value: number) => void,
): { text: string[]; classes: string[] } {
	const vnode = (GatePanel.view as unknown as (v: { attrs: object }) => m.Vnode)({
		attrs: { rows, gate, onGate },
	});
	const drawn = drawVnode(vnode);

	return { text: drawn.text, classes: drawn.classes };
}

describe('GatePanel', () => {
	const GATE = 0.6;
	const rows = [row('neg', -0.34, GATE), row('small', 0.12, GATE), row('pass', 0.7, GATE)];

	it('colours a negative bar as disagree and a positive one as agree', () => {
		const { classes } = draw(rows, GATE);
		expect(classes).toContain('gate-panel__bar--disagree');
		expect(classes).toContain('gate-panel__bar--agree');
	});

	it('writes the sign in the score so colour is not the only cue', () => {
		const { text } = draw(rows, GATE);
		expect(text).toContain('−0.34');
		expect(text).toContain('+0.12');
		expect(text).toContain('+0.70');
	});

	it('says how much a proposal still needs and that a passed one passed', () => {
		const { text } = draw(rows, GATE);
		expect(text).toContain('console.gate_needs(0.94)');
		expect(text).toContain('console.gate_needs(0.48)');
		expect(text).toContain('console.gate_passed');
	});

	it('labels -1, 0, +1 and the gate once under the list', () => {
		const { text } = draw(rows, GATE);
		expect(text).toContain('console.gate_axis_min(−1)');
		expect(text).toContain('0');
		expect(text).toContain('console.gate_axis_max(+1)');
		expect(text).toContain('console.gate_line(0.6)');
	});

	it('draws no bar for exactly 0 and no axis when there are no proposals', () => {
		expect(draw([row('zero', 0, GATE)], GATE).classes).not.toContain('gate-panel__bar--agree');
		expect(draw([], GATE).classes).not.toContain('gate-panel__axis');
	});

	it('puts the gate slider on the board only when the teacher can move the gate', () => {
		expect(draw(rows, GATE).classes).not.toContain('gate-panel__slider');
		expect(draw(rows, GATE, () => undefined).classes).toContain('gate-panel__slider');
	});
});
