import m from 'mithril';
import { t } from '@/lib/i18n';
import { readLessonGate, writeLessonGate } from '@/lib/classroom/gateControl';
import { GATE_MAX, GATE_MIN, GATE_STEP } from '@/lib/classroom/gateScale';
import { gatePercent } from '@/lib/classroom/gatePercent';

/**
 * The gate slider in the settings popover (Trello OM3NH29f): it sets the gate before the proposals step,
 * where the gate board is not on screen yet. Same read, same write and same draft as the slider on the
 * board, so the two always show one value. Its id differs so both can be on the page.
 */

export const ConsoleGateSetting: m.Component = {
	view() {
		const gate = readLessonGate();

		return [
			m('label.console__settings-label', { for: 'gate-slider-settings' }, t('console.gate.label')),
			m('input.console__settings-slider#gate-slider-settings', {
				type: 'range',
				min: String(GATE_MIN),
				max: String(GATE_MAX),
				step: String(GATE_STEP),
				value: String(gate),
				'data-testid': 'gate-slider-settings',
				'aria-describedby': 'gate-slider-settings-help',
				oninput: (e: Event) => {
					writeLessonGate(Number((e.target as HTMLInputElement).value));
				},
			}),
			m('span.console__settings-value', t('console.gate.value', { value: gatePercent(gate) })),
			m('p.console__settings-help#gate-slider-settings-help', t('console.gate.help')),
		];
	},
};
