import m from 'mithril';
import { t } from '@/lib/i18n';
import type { GateRow } from '@/lib/classroom/consoleHelpers';
import { FlipList } from '@/components/FlipList';
import { gatePercent } from '@/lib/classroom/gatePercent';
import {
	GATE_MAX,
	GATE_MIN,
	GATE_STEP,
	SCALE_MAX,
	SCALE_MIN,
	barGeometry,
	gateLabel,
	labelAlign,
	scalePosition,
	signedScore,
} from '@/lib/classroom/gateScale';

/**
 * "הצעות מול השער" (UX section 11, Trello XTaTOChc): one row per proposal on a -1 .. 0 .. +1 scale.
 * 0 is the middle of every track; a bar below 0 grows from there toward -1 in the "disagree" colour,
 * a bar above 0 toward +1 in the "agree" colour. The score carries its sign and the verdict is in
 * words ("passed the goal" / "needs 0.08 more to pass"), so the colour is never the only cue. One
 * axis under the list names -1, 0 and +1 and the gate line. All positions are inline-start based, so
 * in a right-to-left page bars, axis and gate line mirror together.
 */

export interface GatePanelAttrs {
	rows: readonly GateRow[];
	gate: number;
	/** The teacher drags the gate (a 0..1 value); without it the board is read-only. */
	onGate?: (value: number) => void;
}

const GAP_DECIMALS = 2;
const ZERO = 0;

function pos(value: number): Record<string, string> {
	return { '--at': String(scalePosition(value)) };
}

function row(item: GateRow, gate: number): m.Vnode {
	const bar = barGeometry(item.consensus);

	return m(
		'li.gate-panel__row',
		{
			key: item.id,
			'data-key': item.id,
			class: item.passed ? 'gate-panel__row--passed' : '',
		},
		[
			m('span.gate-panel__text', { title: item.text }, item.text),
			m('span.gate-panel__track', { style: pos(gate) }, [
				m('span.gate-panel__zero'),
				bar.side === 'none'
					? null
					: m(`span.gate-panel__bar.gate-panel__bar--${bar.side}`, {
							style: { '--from': String(bar.from), '--span': String(bar.span) },
						}),
				m('span.gate-panel__line'),
			]),
			m(
				`span.gate-panel__score.gate-panel__score--${bar.side}`,
				{ dir: 'ltr' },
				signedScore(item.consensus),
			),
			m(
				'span.gate-panel__note',
				item.passed
					? t('console.gate_passed')
					: t('console.gate_needs', { gap: item.gap.toFixed(GAP_DECIMALS) }),
			),
		],
	);
}

/** A label hung on the scale at `value`; it centres on the point, or leans inward at an end. */
function anchor(value: number, text: string, extra = ''): m.Vnode {
	const at = scalePosition(value);

	return m(
		`span.gate-panel__anchor.gate-panel__anchor--${labelAlign(at)}${extra}`,
		{ style: pos(value) },
		m('span.gate-panel__anchor-text', { dir: 'auto' }, text),
	);
}

function axis(gate: number): m.Vnode {
	return m('div.gate-panel__axis', { 'data-testid': 'gate-axis' }, [
		m('div.gate-panel__scale', [
			m('div.gate-panel__ticks', [
				anchor(
					SCALE_MIN,
					t('console.gate_axis_min', { value: '−1' }),
					'.gate-panel__anchor--disagree',
				),
				anchor(ZERO, '0'),
				anchor(
					SCALE_MAX,
					t('console.gate_axis_max', { value: '+1' }),
					'.gate-panel__anchor--agree',
				),
			]),
			m('div.gate-panel__gate-flag', [
				anchor(
					gate,
					t('console.gate_line', { value: gateLabel(gate) }),
					'.gate-panel__anchor--gate',
				),
			]),
		]),
	]);
}

/** The live gate: drag it during the session; the line, the verdicts, the projector and the phones follow. */
function gateSlider(gate: number, onGate: (value: number) => void): m.Vnode {
	return m('div.gate-panel__control', [
		m('label.gate-panel__control-label', { for: 'gate-slider' }, t('console.gate.label')),
		m('input.gate-panel__slider#gate-slider', {
			type: 'range',
			min: String(GATE_MIN),
			max: String(GATE_MAX),
			step: String(GATE_STEP),
			value: String(gate),
			'data-testid': 'gate-slider',
			'aria-valuetext': t('console.gate_at', { gate: gatePercent(gate) }),
			oninput: (event: Event) => onGate(Number((event.target as HTMLInputElement).value)),
		}),
	]);
}

export const GatePanel: m.Component<GatePanelAttrs> = {
	view({ attrs }) {
		return m('section.gate-panel', { 'aria-labelledby': 'gate-panel-title' }, [
			m('h3.gate-panel__title#gate-panel-title', [
				t('console.gate_title'),
				m('span.gate-panel__gate', ` · ${t('console.gate_at', { gate: gatePercent(attrs.gate) })}`),
			]),
			attrs.onGate ? gateSlider(attrs.gate, attrs.onGate) : null,
			attrs.rows.length === 0
				? m('p.gate-panel__empty', t('console.gate_empty'))
				: [
						m(
							FlipList,
							{ selector: 'ul.gate-panel__list', ids: attrs.rows.map((r) => r.id) },
							attrs.rows.map((r) => row(r, attrs.gate)),
						),
						axis(attrs.gate),
					],
		]);
	},
};
