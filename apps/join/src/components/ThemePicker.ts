import m from 'mithril';
import { ThemeStyle } from '@freedi/shared-types';
import type { Statement } from '@freedi/shared-types';
import {
	setThemeStyle,
	isProjectorThemeActive,
	getActiveThemeStyle,
	applyThemeStyleToDOM,
} from '@/lib/store';
import { PROJECTOR_THEME_ATTRIBUTE } from '@/lib/theme';
import { logError } from '@/lib/logError';
import { t } from '@/lib/i18n';

type ThemeChoice = ThemeStyle | typeof PROJECTOR_THEME_ATTRIBUTE;

// Order goes Serious → Teen → Kids → Projector: left-to-right reads as a
// vibrancy ramp, from formal earth tones, through warm pinks/lavenders, to the
// full neon psychedelic kit, then the plain white-and-black room-screen look.
const THEME_OPTIONS: Array<{ value: ThemeChoice; icon: string; labelKey: string }> = [
	{ value: ThemeStyle.serious, icon: '🎩', labelKey: 'facilitator.theme.serious' },
	{ value: ThemeStyle.playfulTeen, icon: '🌸', labelKey: 'facilitator.theme.playfulTeen' },
	{ value: ThemeStyle.playfulKids, icon: '🎈', labelKey: 'facilitator.theme.playfulKids' },
	{ value: PROJECTOR_THEME_ATTRIBUTE, icon: '📽️', labelKey: 'facilitator.theme.projector' },
];

/** Settings written locally so the palette flips before Firestore confirms. */
function applyOptimistic(value: ThemeChoice, target: Statement): void {
	const settings = target.statementSettings ?? {};
	if (value === PROJECTOR_THEME_ATTRIBUTE) {
		settings.projectorTheme = true;
	} else {
		settings.themeStyle = value;
		settings.projectorTheme = false;
	}
	target.statementSettings = settings;
}

/** Writes to the *main* statement when there's a hub in scope so the chosen
 *  mood applies to the whole join experience; falls back to the question doc on
 *  legacy non-facilitated routes. The DOM `<html data-theme>` attribute is
 *  applied optimistically on click, and the snapshot listener reapplies it once
 *  Firestore confirms — so the palette swaps in instantly without a refresh. */
async function pickTheme(value: ThemeChoice, target: Statement): Promise<void> {
	applyOptimistic(value, target);
	applyThemeStyleToDOM();
	m.redraw();
	try {
		await setThemeStyle(target.statementId, value);
	} catch (error) {
		logError(error, {
			operation: 'ThemePicker.pickTheme',
			statementId: target.statementId,
			metadata: { value },
		});
	}
}

function isChoiceActive(value: ThemeChoice): boolean {
	if (isProjectorThemeActive()) return value === PROJECTOR_THEME_ATTRIBUTE;
	if (value === PROJECTOR_THEME_ATTRIBUTE) return false;

	return getActiveThemeStyle() === value;
}

/** Four-segment theme picker (Serious / Teen / Kids / Projector). Theme is
 *  hub-scoped when there's a main statement — a single write applies to every
 *  sub-question. */
export function renderThemeSegmented(
	question: Statement | null,
	main: Statement | null,
): m.Vnode | null {
	const target = main ?? question;
	if (!target) return null;

	const label = t('facilitator.theme.label');

	return m('.facilitator-panel__row', [
		m('.facilitator-panel__row-main', [
			m('span.facilitator-panel__row-label', [
				m('span.facilitator-panel__row-icon', { 'aria-hidden': 'true' }, '🎨'),
				label,
			]),
			m(
				'.facilitator-panel__segmented',
				{ role: 'radiogroup', 'aria-label': label },
				THEME_OPTIONS.map((opt) => {
					const isActive = isChoiceActive(opt.value);
					const optLabel = t(opt.labelKey);

					return m(
						`button.facilitator-panel__segment.facilitator-panel__segment--icon${isActive ? '.facilitator-panel__segment--active' : ''}`,
						{
							type: 'button',
							role: 'radio',
							'aria-checked': isActive ? 'true' : 'false',
							'aria-label': optLabel,
							title: optLabel,
							onclick: () => {
								void pickTheme(opt.value, target);
							},
						},
						m('span.facilitator-panel__segment-icon', { 'aria-hidden': 'true' }, opt.icon),
					);
				}),
			),
		]),
		m('.facilitator-panel__row-help', t('facilitator.theme.help')),
	]);
}
