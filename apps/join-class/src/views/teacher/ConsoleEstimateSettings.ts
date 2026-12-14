import m from 'mithril';
import { impactEstimateSettingsOf } from '@freedi/shared-types';
import type { ImpactEstimateSettings, Statement } from '@freedi/shared-types';
import { listPacks } from '@freedi/simulation-model';
import type { PackSummary } from '@freedi/simulation-model';
import { t } from '@/lib/i18n';
import { getMainStatement } from '@/lib/store';
import { setEstimateSettings } from './consoleActions';
import { isBusy } from './consoleState';
import { settingsSelect } from './TableSettingsControls';
import type { SelectOption } from './TableSettingsControls';

/**
 * "הערכת השפעה" group of the console's settings popover
 * (docs/ia/join-class-impact-estimate.md 8): the switch, the model pack and the
 * classmates switch. Saved on change on the lesson's main statement
 * (`statementSettings.impactEstimate`). With the feature off the pack and the
 * classmates switch stay on screen, disabled, with their value kept.
 */

export const ESTIMATE_SETTINGS_CLASS = 'estimate-settings';

const ID = {
	on: 'estimate-settings-on',
	pack: 'estimate-settings-pack',
	classmates: 'estimate-settings-classmates',
} as const;

/** The select's value for "no model, hypothesis only" (a pack id is never empty). */
const NO_PACK = '';

/** While there is one pack it is the preselected one; with more, the teacher chooses. */
export function defaultPackId(packs: readonly PackSummary[]): string | null {
	return packs.length === 1 ? packs[0].id : null;
}

/**
 * The settings as the group shows them. A lesson that never touched the feature
 * shows it off, with the default pack already in the select.
 */
export function shownEstimateSettings(
	main: Statement | null | undefined,
	packs: readonly PackSummary[],
): ImpactEstimateSettings {
	const stored = impactEstimateSettingsOf(main);
	const untouched = main?.statementSettings?.impactEstimate === undefined;

	return untouched ? { ...stored, packId: defaultPackId(packs) } : stored;
}

/** The pack's name for the status line; the fixed "no model" words when there is none. */
export function packLabel(packId: string | null, packs: readonly PackSummary[]): string {
	return packs.find((pack) => pack.id === packId)?.name ?? t('console.estimate.pack_none');
}

interface SwitchRow {
	id: string;
	label: string;
	help: readonly string[];
	on: boolean;
	disabled: boolean;
	onChange: (on: boolean) => void;
}

/** A labelled switch with its help lines, each tied to the control. */
function switchRow(row: SwitchRow): m.Vnode {
	const helpIds = row.help.map((_, index) => `${row.id}-help-${index}`);

	return m('.table-settings__row', [
		m('input.table-settings__switch', {
			id: row.id,
			type: 'checkbox',
			role: 'switch',
			checked: row.on,
			disabled: row.disabled,
			'aria-checked': row.on ? 'true' : 'false',
			'aria-describedby': helpIds.join(' '),
			'data-testid': row.id,
			onchange: (e: Event) => row.onChange((e.target as HTMLInputElement).checked),
		}),
		m('label.table-settings__label', { for: row.id }, row.label),
		row.help.map((text, index) => m('p.table-settings__help', { id: helpIds[index] }, text)),
	]);
}

function packOptions(packs: readonly PackSummary[]): SelectOption<string>[] {
	return [
		...packs.map((pack) => ({ value: pack.id, label: pack.name })),
		// A fixed UI string, always the last option.
		{ value: NO_PACK, label: t('console.estimate.pack_none') },
	];
}

export const ConsoleEstimateSettings: m.Component = {
	view() {
		const main = getMainStatement();
		const packs = listPacks();
		const shown = shownEstimateSettings(main, packs);
		const busy = !main || isBusy('estimateSetting');
		const save = (patch: Partial<ImpactEstimateSettings>): void => {
			void setEstimateSettings({ ...shown, ...patch });
		};

		return m(
			`fieldset.table-settings.${ESTIMATE_SETTINGS_CLASS}`,
			{ 'data-testid': ESTIMATE_SETTINGS_CLASS },
			[
				m('legend.table-settings__legend', t('console.estimate.group')),
				switchRow({
					id: ID.on,
					label: t('console.estimate.on'),
					help: [t('console.estimate.help'), t('console.estimate.help_from_now')],
					on: shown.enabled,
					disabled: busy,
					onChange: (enabled) => save({ enabled }),
				}),
				settingsSelect<string>({
					id: ID.pack,
					label: t('console.estimate.pack'),
					help: t('console.estimate.pack_help'),
					value: shown.packId ?? NO_PACK,
					options: packOptions(packs),
					disabled: busy || !shown.enabled,
					onChange: (packId) => save({ packId: packId === NO_PACK ? null : packId }),
				}),
				switchRow({
					id: ID.classmates,
					label: t('console.estimate.classmates'),
					help: [t('console.estimate.classmates_help')],
					on: shown.showToClassmates,
					disabled: busy || !shown.enabled,
					onChange: (showToClassmates) => save({ showToClassmates }),
				}),
			],
		);
	},
};
