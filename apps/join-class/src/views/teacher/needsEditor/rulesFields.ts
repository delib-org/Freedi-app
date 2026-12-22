import m from 'mithril';
import { MAX_TABLE_SIZE, MIN_TABLE_SIZE } from '@freedi/shared-types';
import { t } from '@/lib/i18n';
import { digitsOf } from '@/lib/needs/clockView';
import { fieldError } from '../planFields';
import { RULES_KEY, commitRules, rulesShown } from '../planNeedsSettings';
import { settingsSelect, type SelectOption } from '../TableSettingsControls';
import '@/styles/table-settings.scss';

/**
 * The game's rules (planning IA 7.1): students in a group, the word limit of a proposal, how long
 * one student writes, and the class goal. All have a suggested value, so none is ever missing.
 */

const GROUP_SIZE_MAX_OFFERED = 10;
const WORD_LIMITS = [25, 30, 35, 40, 45, 50, 60, 80, 100] as const;
/** 0 = no limit. */
const PEN_SECONDS = [30, 60, 90, 120, 180, 300, 0] as const;
const PERCENT = 100;
const GOALS_PERCENT = [50, 60, 70, 80, 90, 100] as const;

const withCurrent = (list: readonly number[], current: number): number[] =>
	(list.includes(current) ? [...list] : [...list, current]).sort((a, b) => a - b);

function choices(values: readonly number[], label: (n: number) => string): SelectOption[] {
	return values.map((value) => ({ value, label: label(value) }));
}

function groupSizeSelect(size: number): m.Children {
	const sizes = Array.from(
		{ length: Math.min(GROUP_SIZE_MAX_OFFERED, MAX_TABLE_SIZE) - MIN_TABLE_SIZE + 1 },
		(_, i) => MIN_TABLE_SIZE + i,
	);

	return settingsSelect({
		id: 'rules-group-size',
		label: t('plan.rules.group_size'),
		help: t('plan.rules.group_size_help'),
		value: size,
		options: choices(withCurrent(sizes, size), (n) => String(n)),
		onChange: (value) => commitRules({ tableSize: value }),
	});
}

function wordLimitSelect(words: number): m.Children {
	return settingsSelect({
		id: 'rules-max-words',
		label: t('plan.rules.max_words'),
		help: t('plan.rules.max_words_help'),
		value: words,
		options: choices(withCurrent(WORD_LIMITS, words), (n) => t('plan.rules.words', { n })),
		onChange: (value) => commitRules({ proposalMaxWords: value }),
	});
}

export const penTimeLabel = (seconds: number): string =>
	seconds > 0 ? t('plan.rules.minutes', { n: digitsOf(seconds) }) : t('plan.rules.pen_no_limit');

function penTimeSelect(seconds: number): m.Children {
	const known = PEN_SECONDS.some((choice) => choice === seconds);

	return settingsSelect({
		id: 'rules-pen-time',
		label: t('plan.rules.pen_time'),
		help: t('plan.rules.pen_time_help'),
		value: seconds,
		options: choices(known ? PEN_SECONDS : [seconds, ...PEN_SECONDS], penTimeLabel),
		onChange: (value) => commitRules({ penSeconds: value }),
	});
}

function goalSelect(share: number): m.Children {
	const percent = Math.round(share * PERCENT);

	return settingsSelect({
		id: 'rules-goal',
		label: t('plan.rules.goal'),
		help: t('plan.rules.goal_help', { n: percent }),
		value: percent,
		options: choices(withCurrent(GOALS_PERCENT, percent), (n) => `${n}%`),
		onChange: (value) => commitRules({ goalShare: value / PERCENT }),
	});
}

export function renderRulesFields(): m.Vnode {
	const rules = rulesShown();

	return m('.plan-rules', [
		groupSizeSelect(rules.tableSize),
		wordLimitSelect(rules.proposalMaxWords ?? 0),
		penTimeSelect(rules.penSeconds ?? 0),
		goalSelect(rules.goalShare),
		fieldError(RULES_KEY),
	]);
}
