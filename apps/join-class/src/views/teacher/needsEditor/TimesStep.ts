import m from 'mithril';
import { NEEDS_STEP_KEY } from '@freedi/shared-types';
import { t } from '@/lib/i18n';
import {
	LENGTH_RANGE,
	ROUND_STEP_KEYS,
	SPEAK_RANGE,
	clockText,
	fitOf,
	minutesText,
	stepRowsOf,
	timeAfter,
	totalSecondsOf,
	type StepRow,
	type TimeRange,
} from '@/lib/classroom/needsPlanTime';
import { fieldValue } from '../planController';
import { onDetailInput } from '../planDetails';
import { field, fieldError } from '../planFields';
import {
	STEPS_KEY,
	commitSpeakSeconds,
	commitStep,
	commitStepsReset,
	rulesShown,
	snapshotShown,
	stepKey,
} from '../planNeedsSettings';
import { renderClassSizeField } from './ClassSizeField';
import { fitText } from './fitText';
import { renderRulesLine } from './RulesLine';
import { stepFrame } from './stepFrame';

/**
 * The last step, "זמנים" (planning IA 7.1, 9): how long the whole game takes, a bar with the game's steps
 * by their length, and the times of the chosen one. In the steps with a speaking round the time of
 * each student is one setting for all of them, with what it makes of the whole round, apart from
 * the time to write or to choose a question. Everything already has a suggested value.
 */

const NOTE_MAX_LENGTH = 200;
const NOTE_ROWS = 2;

/** The step whose times are open. The opening is first: the video decides its length. */
let chosen: string = NEEDS_STEP_KEY.opening;

export function resetTimes(): void {
	chosen = NEEDS_STEP_KEY.opening;
}

export function rowShown(): StepRow {
	const rows = stepRowsOf(snapshotShown());

	return rows.find((row) => row.key === chosen) ?? rows[0];
}

const nameOf = (row: StepRow): string => t(`plan.steps.name.${row.key}`);

function barButton(row: StepRow): m.Vnode {
	const isChosen = row.key === chosen;

	return m(
		'button.time-bar__step',
		{
			key: row.key,
			type: 'button',
			class: `time-bar__step--${row.number}`,
			style: { '--seconds': String(row.seconds) },
			'aria-pressed': isChosen ? 'true' : 'false',
			'aria-label': t('needsEditor.times.step_aria', {
				n: row.number,
				name: nameOf(row),
				time: clockText(row.seconds),
			}),
			'data-tip': `${nameOf(row)} · ${clockText(row.seconds)}`,
			'data-step': row.key,
			onclick: () => {
				chosen = row.key;
			},
		},
		[m('span.time-bar__number', row.number), m('span.time-bar__name', nameOf(row))],
	);
}

function renderTotal(): m.Vnode {
	const snapshot = snapshotShown();
	const seconds = totalSecondsOf(snapshot);
	const minutes = t('plan.steps.minutes', { n: minutesText(seconds) });

	return m('.needs-total', [
		m('p.needs-total__words', { role: 'status', 'data-testid': 'plan-total' }, [
			m('strong.needs-total__time', minutes),
			m(
				'span.needs-total__fit',
				{ class: `needs-total__fit--${fitOf(seconds).kind}` },
				fitText(snapshot),
			),
		]),
		m(
			'button.btn.btn--tertiary',
			{ type: 'button', 'data-action': 'reset-steps', onclick: commitStepsReset },
			t('plan.steps.reset'),
		),
	]);
}

interface TimeSetting {
	/** Names the setting in the markup. */
	id: string;
	label: string;
	help: string;
	seconds: number;
	range: TimeRange;
	onChange: (seconds: number) => void;
}

function timeButton(setting: TimeSetting, direction: 1 | -1): m.Vnode {
	const { label, seconds, range } = setting;
	const next = timeAfter(seconds, direction, range);
	const action = t(direction > 0 ? 'needsEditor.times.more' : 'needsEditor.times.less');

	return m(
		'button.stepper__button',
		{
			type: 'button',
			// kept in the tab order at the end of the range, so the keyboard does not lose its place
			'aria-disabled': next === seconds ? 'true' : undefined,
			'aria-label': t('teacher.row.for', { action, name: label }),
			'data-by': direction,
			onclick: () => {
				if (next !== seconds) setting.onChange(next);
			},
		},
		direction > 0 ? '+' : '−',
	);
}

function timeSetting(setting: TimeSetting): m.Vnode {
	return m('.time-setting', { key: setting.id, 'data-time': setting.id }, [
		m('.time-setting__words', [
			m('p.time-setting__label', setting.label),
			setting.help === '' ? null : m('p.time-setting__help', setting.help),
		]),
		m('.stepper', { role: 'group', 'aria-label': setting.label }, [
			timeButton(setting, -1),
			m('output.stepper__value', { dir: 'ltr' }, clockText(setting.seconds)),
			timeButton(setting, 1),
		]),
	]);
}

function lengthSetting(row: StepRow): TimeSetting {
	return {
		id: 'length',
		label: t('plan.steps.length'),
		help: row.key === NEEDS_STEP_KEY.opening ? t('needsEditor.times.video_help') : '',
		seconds: row.seconds,
		range: LENGTH_RANGE,
		onChange: (seconds) => commitStep(row.key, { seconds }),
	};
}

/** The speaking time, and every other step that a change of it changes too. */
function speakSetting(row: StepRow): TimeSetting {
	const { tableSize, speakSeconds, turnGapSeconds: gap = 0 } = rulesShown();
	const [n, k] = stepRowsOf(snapshotShown())
		.filter(({ key }) => key !== row.key && ROUND_STEP_KEYS.includes(key))
		.map(({ number }) => number);
	const total = clockText(row.roundSeconds ?? 0);

	return {
		id: 'speak',
		label: t('needsEditor.times.speak'),
		help:
			k === undefined
				? t('needsEditor.times.speak_help', { size: tableSize, total, gap, n })
				: t('needsEditor.times.speak_help_two', { size: tableSize, total, gap, n, k }),
		seconds: speakSeconds,
		range: SPEAK_RANGE,
		onChange: commitSpeakSeconds,
	};
}

function askSetting(row: StepRow): TimeSetting {
	return {
		id: 'ask',
		label: t('needsEditor.times.ask'),
		help: t('needsEditor.times.ask_help'),
		seconds: row.askSeconds ?? 0,
		range: LENGTH_RANGE,
		onChange: (seconds) => commitStep(row.key, { seconds }),
	};
}

function writeSetting(row: StepRow): TimeSetting {
	return {
		id: 'write',
		label: t(`plan.steps.write.${row.key}`),
		help: t(`needsEditor.times.write_help.${row.key}`),
		seconds: row.writeSeconds ?? 0,
		range: LENGTH_RANGE,
		onChange: (writeSeconds) => commitStep(row.key, { writeSeconds }),
	};
}

const RATE_PARTS = ['rate', 'improve', 'rateAgain'] as const;

/** The rating: the class rates, the groups improve, the class rates again. */
function rateSettings(row: StepRow): TimeSetting[] {
	return RATE_PARTS.map((part) => ({
		id: part,
		label: t(`needsEditor.times.${part}`),
		help: t(`needsEditor.times.${part}_help`),
		seconds: row[`${part}Seconds`] ?? 0,
		range: LENGTH_RANGE,
		onChange: (seconds) => commitStep(row.key, { [`${part}Seconds`]: seconds }),
	}));
}

/** In the order of the step: a question is chosen before the round, and writing comes after it. */
function settingsOf(row: StepRow): TimeSetting[] {
	if (row.key === NEEDS_STEP_KEY.rate) return rateSettings(row);
	if (row.lengthEditable) return [lengthSetting(row)];

	return row.key === NEEDS_STEP_KEY.guiding
		? [askSetting(row), speakSetting(row)]
		: [speakSetting(row), writeSetting(row)];
}

/** What she wants to say or remember at this step. Only she sees it. */
function noteField(row: StepRow): m.Vnode {
	const key = `${stepKey(row.key)}:note`;
	const label = t('plan.steps.note');

	return m('details.time-panel__note', { key: `note-${row.key}`, open: row.note !== '' }, [
		m('summary.time-panel__note-toggle', label),
		field({
			key,
			label,
			value: fieldValue(key, row.note),
			placeholder: t('plan.steps.note_help'),
			max: NOTE_MAX_LENGTH,
			rows: NOTE_ROWS,
			className: 'plan-card__text',
			onValue: (v) => onDetailInput(key, v, NOTE_MAX_LENGTH),
			onCommit: () => {
				const text = fieldValue(key, row.note).trim();
				if (text !== row.note) commitStep(row.key, { teacherNote: text });
			},
		}),
	]);
}

function renderPanel(row: StepRow): m.Vnode {
	return m('section.time-panel', { 'aria-labelledby': 'time-panel-title' }, [
		m('.time-panel__head', [
			m(
				'h3.time-panel__title',
				{ id: 'time-panel-title' },
				t('needsEditor.times.step', { n: row.number, name: nameOf(row) }),
			),
			m('bdi.time-panel__length', { dir: 'ltr' }, clockText(row.seconds)),
		]),
		settingsOf(row).map(timeSetting),
		m('.time-panel__more', [noteField(row)]),
		fieldError(stepKey(row.key)),
		fieldError(STEPS_KEY),
	]);
}

export function renderTimesStep(): m.Children {
	const rows = stepRowsOf(snapshotShown());

	return stepFrame(t('needsEditor.times.title'), t('needsEditor.times.lead'), [
		renderTotal(),
		m(
			'.time-bar',
			{ role: 'group', 'aria-label': t('needsEditor.times.bar') },
			rows.map(barButton),
		),
		renderPanel(rowShown()),
		renderClassSizeField(),
		renderRulesLine(),
	]);
}
