/**
 * The phase picker on Set: one choice among the facilitator's phases, each
 * showing its name and length. Replaces the preset chips while phases exist.
 * Phases follow reading direction; only the m:ss inside stays left-to-right.
 */

import { formatClock } from '../logic/clock';
import type { Phase } from '../logic/phases';
import { fill, type Strings } from '../lib/i18n';
import { button, el } from './dom';

const SECOND_MS = 1000;

export function phaseLabel(phase: Phase, index: number, strings: Strings): string {
	return phase.name || fill(strings.phaseN, { n: index + 1 });
}

export interface PhasePicker {
	root: HTMLElement;
	render(phases: readonly Phase[] | null, selected: number | null, strings: Strings): void;
}

export function createPhasePicker(onPick: (index: number) => void): PhasePicker {
	const root = el('div', 'phase-picker');
	let builtFor = '';
	let buttons: HTMLButtonElement[] = [];

	root.setAttribute('role', 'group');

	return {
		root,
		render(phases, selected, strings) {
			root.hidden = phases === null;
			root.setAttribute('aria-label', strings.phases);
			if (phases === null) return;

			const key = JSON.stringify([phases, strings.phaseN]);

			if (key !== builtFor) {
				builtFor = key;
				buttons = phases.map((phase, index) => {
					const item = button('phase-picker__item');
					const name = el('span', 'phase-picker__name', phaseLabel(phase, index, strings));
					const clock = el('span', 'phase-picker__clock', formatClock(phase.seconds * SECOND_MS));

					clock.dir = 'ltr';
					item.append(name, clock);
					item.addEventListener('click', () => onPick(index));

					return item;
				});
				root.replaceChildren(...buttons);
			}
			buttons.forEach((item, index) =>
				item.setAttribute('aria-pressed', String(index === selected)),
			);
		},
	};
}
