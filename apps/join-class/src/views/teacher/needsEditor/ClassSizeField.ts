import m from 'mithril';
import { MAX_PLANNED_CLASS_SIZE, plannedClassSize } from '@/lib/classroom/classSize';
import { t } from '@/lib/i18n';
import { groupsLine } from '../groupsLine';
import { dropDraft, fieldValue } from '../planController';
import { onDetailInput } from '../planDetails';
import { fieldError } from '../planFields';
import { CLASS_SIZE_KEY, commitClassSize, rulesShown, snapshotShown } from '../planNeedsSettings';

/**
 * "כמה תלמידים בערך?" in the planning (Trello T7XB8TnY): the number the form that opens a game
 * starts with, and how many groups it makes. Typed or stepped; it saves like every plan field.
 */

const INPUT_ID = 'plan-class-size';
const MAX_DIGITS = String(MAX_PLANNED_CLASS_SIZE).length;

function sizeShown(): number {
	return plannedClassSize(snapshotShown().settings);
}

function stepButton(by: 1 | -1): m.Vnode {
	const next = sizeShown() + by;
	const atEnd = next < 1 || next > MAX_PLANNED_CLASS_SIZE;

	return m(
		'button.stepper__button',
		{
			type: 'button',
			// kept in the tab order at the end of the range, so the keyboard does not lose its place
			'aria-disabled': atEnd ? 'true' : undefined,
			'aria-label': t(by > 0 ? 'teacher.lesson.students_more' : 'teacher.lesson.students_fewer'),
			'data-by': by,
			onclick: () => {
				if (!atEnd) commitClassSize(next);
			},
		},
		by > 0 ? '+' : '−',
	);
}

function commitTyped(): void {
	const typed = parseInt(fieldValue(CLASS_SIZE_KEY, ''), 10);
	dropDraft(CLASS_SIZE_KEY);
	// an empty or meaningless field goes back to the number that is saved
	if (typed >= 1 && typed !== sizeShown()) commitClassSize(typed);
}

export function renderClassSizeField(): m.Vnode {
	return m('.time-setting', { 'data-time': 'class-size' }, [
		m('.time-setting__words', [
			m('label.time-setting__label', { for: INPUT_ID }, t('teacher.lesson.students_label')),
			m(
				'p.time-setting__help',
				{ role: 'status' },
				groupsLine(sizeShown(), rulesShown().tableSize),
			),
			fieldError(CLASS_SIZE_KEY),
		]),
		m('.stepper', [
			stepButton(-1),
			m('input.stepper__value', {
				id: INPUT_ID,
				type: 'number',
				inputmode: 'numeric',
				min: '1',
				max: String(MAX_PLANNED_CLASS_SIZE),
				step: '1',
				value: fieldValue(CLASS_SIZE_KEY, String(sizeShown())),
				'data-field': 'class-size',
				oninput: (e: Event) =>
					onDetailInput(CLASS_SIZE_KEY, (e.target as HTMLInputElement).value, MAX_DIGITS),
				onblur: commitTyped,
				onkeydown: (e: KeyboardEvent) => {
					if (e.key === 'Enter') (e.target as HTMLElement).blur();
				},
			}),
			stepButton(1),
		]),
	]);
}
