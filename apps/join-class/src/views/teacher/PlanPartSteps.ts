import m from 'mithril';
import { t } from '@/lib/i18n';
import {
	clockText,
	lengthChoices,
	speakChoices,
	stepRowsOf,
	writeChoices,
	type StepRow,
} from '@/lib/classroom/needsPlanTime';
import { fieldValue } from './planController';
import { onDetailInput } from './planDetails';
import { field, fieldError } from './planFields';
import {
	STEPS_KEY,
	commitSpeakSeconds,
	commitStep,
	commitStepsReset,
	rulesShown,
	snapshotShown,
	stepKey,
} from './planNeedsSettings';
import { renderPart } from './planParts';
import { renderTotalLine } from './planTotalLine';
import { settingsSelect } from './TableSettingsControls';

/**
 * "השלבים והזמן" (planning IA 7.1, 9): how long each student speaks, then nine rows in the
 * fixed order of the game. A row opens to its length and a note; the two round steps (צרכים,
 * הצעת הקבוצה) show the speaking round, which is group size times speaking time, and the
 * writing time apart, so the teacher sees how long each student has and how long they write.
 */

const NOTE_MAX_LENGTH = 200;
const NOTE_ROWS = 2;
const noteKey = (key: string): string => `${stepKey(key)}:note`;

function lengthSelect(row: StepRow): m.Children {
	return settingsSelect({
		id: `step-length-${row.key}`,
		label: t('plan.steps.length'),
		help: '',
		value: row.seconds,
		options: lengthChoices(row.seconds).map((seconds) => ({
			value: seconds,
			label: clockText(seconds),
		})),
		onChange: (seconds) => commitStep(row.key, { seconds }),
	});
}

function writeSelect(row: StepRow): m.Children {
	const write = row.writeSeconds ?? 0;

	return settingsSelect({
		id: `step-write-${row.key}`,
		label: t(`plan.steps.write.${row.key}`),
		help: '',
		value: write,
		options: writeChoices(write).map((seconds) => ({ value: seconds, label: clockText(seconds) })),
		onChange: (seconds) => commitStep(row.key, { writeSeconds: seconds }),
	});
}

function roundLine(row: StepRow): m.Children {
	const rules = rulesShown();

	return m(
		'p.plan-steps__round',
		t('plan.steps.round', {
			size: rules.tableSize,
			each: clockText(rules.speakSeconds),
			total: clockText(row.roundSeconds ?? 0),
		}),
	);
}

function noteField(row: StepRow): m.Children {
	const key = noteKey(row.key);
	const label = t('plan.steps.note');
	const commit = (): void => {
		const draft = fieldValue(key, row.note);
		const text = draft.trim().slice(0, NOTE_MAX_LENGTH);
		if (text !== row.note) commitStep(row.key, { teacherNote: text });
	};

	return m('label.plan-steps__note', [
		m('span.plan-details__label', label),
		field({
			key,
			label,
			value: fieldValue(key, row.note),
			placeholder: t('plan.steps.note_help'),
			max: NOTE_MAX_LENGTH,
			rows: NOTE_ROWS,
			className: 'plan-card__text',
			onValue: (v) => onDetailInput(key, v, NOTE_MAX_LENGTH),
			onCommit: commit,
		}),
		fieldError(stepKey(row.key)),
	]);
}

function renderRow(row: StepRow): m.Vnode {
	const name = t(`plan.steps.name.${row.key}`);

	return m('li.plan-steps__item', { key: row.key, 'data-step': row.key }, [
		m('details.plan-steps__row', [
			m('summary.plan-steps__summary', [
				m('span.plan-steps__number', { 'aria-hidden': 'true' }, row.number),
				m('span.plan-steps__name', name),
				row.note !== '' ? m('span.plan-steps__has-note', t('plan.steps.has_note')) : null,
				m('span.plan-steps__length', clockText(row.seconds)),
			]),
			m('.plan-steps__panel', [
				row.lengthEditable ? lengthSelect(row) : [roundLine(row), writeSelect(row)],
				noteField(row),
			]),
		]),
	]);
}

function speakSelect(): m.Children {
	const speak = rulesShown().speakSeconds;

	return settingsSelect({
		id: 'steps-speak',
		label: t('plan.speak_time'),
		help: t('plan.steps.speak_help'),
		value: speak,
		options: speakChoices(speak).map((seconds) => ({ value: seconds, label: clockText(seconds) })),
		onChange: commitSpeakSeconds,
	});
}

export function renderStepsPart(): m.Vnode {
	const snapshot = snapshotShown();

	return renderPart('steps', null, [
		m('p.plan__help', t('plan.steps.help')),
		speakSelect(),
		m(
			'ol.plan-steps__list',
			{ 'aria-label': t('plan.part.steps') },
			stepRowsOf(snapshot).map(renderRow),
		),
		renderTotalLine(snapshot, 'plan-total--part'),
		m(
			'button.btn.btn--tertiary.btn--small.plan-steps__reset',
			{ type: 'button', 'data-action': 'reset-steps', onclick: commitStepsReset },
			t('plan.steps.reset'),
		),
		fieldError(STEPS_KEY),
	]);
}
