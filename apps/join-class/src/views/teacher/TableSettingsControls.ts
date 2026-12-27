import m from 'mithril';
import {
	CLASS_PROPOSAL_LIMITS,
	MAX_TABLE_SIZE,
	MIN_TABLE_SIZE,
	PROPOSALS_TURNS_CHOICES,
	SPEAK_SECONDS_CHOICES,
} from '@freedi/shared-types';
import type { ClassProposalLimit } from '@freedi/shared-types';
import { t } from '@/lib/i18n';
import '@/styles/table-settings.scss';

/**
 * The lesson's table-talk controls (IA 25), drawn the same way on the plan
 * screen and in the console's settings popover: a switch for "students may add
 * their own question" and (IA 25.5, 25.6) native selects for the speaking time
 * and the number of turns at Proposals. Presentational only: the caller owns
 * the value, the save and the error line. `scope` picks the i18n family
 * (`plan.*` or `console.*`).
 */

export type SettingsScope = 'plan' | 'console';

export interface OwnQuestionsAttrs {
	scope: SettingsScope;
	on: boolean;
	disabled?: boolean;
	/** Other words under the switch than the scope's own. */
	helpKey?: string;
	/** The plan has no question and students cannot add one: a warning under the switch. */
	showNoneWarning?: boolean;
	onChange: (on: boolean) => void;
}

/** "Students may add their own question": a labelled switch with its help line. */
export const OwnQuestionsSwitch: m.Component<OwnQuestionsAttrs> = {
	view({ attrs }) {
		const id = `table-settings-own-${attrs.scope}`;

		return m('.table-settings__row', [
			m('input.table-settings__switch', {
				id,
				type: 'checkbox',
				role: 'switch',
				checked: attrs.on,
				disabled: attrs.disabled,
				'aria-checked': attrs.on ? 'true' : 'false',
				'aria-describedby': `${id}-help`,
				'data-testid': id,
				onchange: (e: Event) => attrs.onChange((e.target as HTMLInputElement).checked),
			}),
			m('label.table-settings__label', { for: id }, t(`${attrs.scope}.own_questions`)),
			m(
				'p.table-settings__help',
				{ id: `${id}-help` },
				t(attrs.helpKey ?? `${attrs.scope}.own_questions_help`),
			),
			attrs.showNoneWarning && !attrs.on
				? m(
						'p.table-settings__warning',
						{ role: 'status', 'data-testid': 'own-questions-none' },
						t('plan.own_questions_none'),
					)
				: null,
		]);
	},
};

export interface SelectOption<T extends number | string = number> {
	value: T;
	label: string;
}

export interface SettingsSelectAttrs<T extends number | string> {
	id: string;
	label: string;
	help: string;
	value: T;
	options: readonly SelectOption<T>[];
	disabled?: boolean;
	onChange: (value: T) => void;
}

/** A labelled native select with its help line (44 px tall, described by the help). */
export function settingsSelect<T extends number | string>(
	attrs: SettingsSelectAttrs<T>,
): m.Children {
	const { id } = attrs;

	return m('.table-settings__select-row', [
		m('label.table-settings__select-label', { for: id }, attrs.label),
		m(
			'select.table-settings__select',
			{
				id,
				value: String(attrs.value),
				disabled: attrs.disabled,
				'aria-describedby': `${id}-help`,
				'data-testid': id,
				onchange: (e: Event) => {
					const raw = (e.target as HTMLSelectElement).value;
					const picked = attrs.options.find((option) => String(option.value) === raw);
					if (picked) attrs.onChange(picked.value);
				},
			},
			attrs.options.map((option) =>
				m(
					'option',
					{
						key: option.value,
						value: String(option.value),
						selected: option.value === attrs.value,
					},
					option.label,
				),
			),
		),
		m('p.table-settings__help', { id: `${id}-help` }, attrs.help),
	]);
}

export interface SpeakTimeAttrs {
	scope: SettingsScope;
	seconds: number;
	disabled?: boolean;
	onChange: (seconds: number) => void;
}

/** "Time to talk" (IA 25.5): SPEAK_SECONDS_CHOICES, half a minute to 5 minutes. */
export const SpeakTimeSelect: m.Component<SpeakTimeAttrs> = {
	view({ attrs }) {
		return settingsSelect({
			id: `table-settings-speak-${attrs.scope}`,
			label: t(`${attrs.scope}.speak_time`),
			help: t(`${attrs.scope}.speak_time_help`),
			value: attrs.seconds,
			options: SPEAK_SECONDS_CHOICES.map((seconds) => ({
				value: seconds,
				label: t(`plan.speak_time_${seconds}`),
			})),
			disabled: attrs.disabled,
			onChange: attrs.onChange,
		});
	},
};

export interface ProposalsTurnsAttrs {
	scope: SettingsScope;
	turns: number;
	disabled?: boolean;
	onChange: (turns: number) => void;
}

/** "Turns at Proposals" (IA 25.6): PROPOSALS_TURNS_CHOICES, 1 to 3; "another turn" can go past them. */
export const ProposalsTurnsSelect: m.Component<ProposalsTurnsAttrs> = {
	view({ attrs }) {
		return settingsSelect({
			id: `table-settings-turns-${attrs.scope}`,
			label: t(`${attrs.scope}.proposals_turns`),
			help: t(`${attrs.scope}.proposals_turns_help`),
			value: attrs.turns,
			options: PROPOSALS_TURNS_CHOICES.map((turns) => ({ value: turns, label: String(turns) })),
			disabled: attrs.disabled,
			onChange: attrs.onChange,
		});
	},
};

export interface ProposalLimitAttrs {
	scope: SettingsScope;
	limit: ClassProposalLimit;
	disabled?: boolean;
	onChange: (limit: ClassProposalLimit) => void;
}

/** "Proposals per student": one (the default) or unlimited, same words on both screens. */
export const ProposalLimitSelect: m.Component<ProposalLimitAttrs> = {
	view({ attrs }) {
		return settingsSelect<ClassProposalLimit>({
			id: `table-settings-proposal-limit-${attrs.scope}`,
			label: t(`${attrs.scope}.proposal_limit`),
			help: t(`${attrs.scope}.proposal_limit_help`),
			value: attrs.limit,
			options: CLASS_PROPOSAL_LIMITS.map((limit) => ({
				value: limit,
				label: t(`console.proposal_limit_${limit}`),
			})),
			disabled: attrs.disabled,
			onChange: attrs.onChange,
		});
	},
};

export interface TableSizeAttrs {
	size: number;
	disabled?: boolean;
	onChange: (size: number) => void;
}

const TABLE_SIZE_OPTIONS: readonly SelectOption[] = Array.from(
	{ length: MAX_TABLE_SIZE - MIN_TABLE_SIZE + 1 },
	(_, i) => ({ value: MIN_TABLE_SIZE + i, label: String(MIN_TABLE_SIZE + i) }),
);

/** "Seats per table": MIN_TABLE_SIZE..MAX_TABLE_SIZE (3 to 20, the most people at one table); applies at the next deal. Console only. */
export const TableSizeSelect: m.Component<TableSizeAttrs> = {
	view({ attrs }) {
		return settingsSelect({
			id: 'table-settings-size-console',
			label: t('console.table_size'),
			help: t('console.table_size_help'),
			value: attrs.size,
			options: TABLE_SIZE_OPTIONS,
			disabled: attrs.disabled,
			onChange: attrs.onChange,
		});
	},
};

export interface TableSizeFromRegistrationAttrs {
	size: number;
}

/** A connected lesson has no seats setting of its own: the registration's number, read-only. */
export const TableSizeFromRegistration: m.Component<TableSizeFromRegistrationAttrs> = {
	view({ attrs }) {
		return m('.table-settings__select-row', { 'data-testid': 'table-size-from-registration' }, [
			m('p.table-settings__select-label', t('console.table_size')),
			m('p.table-settings__help', t('console.table_size.from_registration', { n: attrs.size })),
		]);
	},
};
