import m from 'mithril';
import {
	MAX_QUESTION_ROUNDS,
	QUESTIONS_PLACE,
	guidingQuestionsOf,
	questionRoundsOf,
	questionsPlaceOf,
} from '@freedi/shared-types';
import type { QuestionsPlace } from '@freedi/shared-types';
import '@/styles/table-settings.scss';
import { t } from '@/lib/i18n';
import { addNewCard, fieldValue, getPlan, getVisibleNewCards, reorder } from '../planController';
import { fieldError } from '../planFields';
import { OWN_QUESTIONS_KEY, commitOwnQuestions, ownQuestionsOn } from '../planLessonSettings';
import {
	QUESTION_ROUNDS_KEY,
	commitQuestionRounds,
	commitQuestionsPlace,
	snapshotShown,
} from '../planNeedsSettings';
import { renderGuidingCard, renderNewCard } from '../PlanQuestionCards';
import { OwnQuestionsSwitch } from '../TableSettingsControls';
import { stepFrame } from './stepFrame';

/**
 * Step 4, "שאלות חקירה": how many rounds of questions the groups talk about, which questions,
 * whether the students may write their own, and where in the game it comes. No rounds: only the
 * first control, and the game goes on without the step. Nothing is deleted when it is turned off.
 */

/** More would not fit a phone. A longer list from another plan shows whole, without "+". */
const MAX_QUESTIONS = 8;
const ROUNDS_LABEL_ID = 'needs-question-rounds';
const PLACE_NAME = 'needs-questions-place';

const PLACES: ReadonlyArray<[QuestionsPlace, string]> = [
	[QUESTIONS_PLACE.beforeNeeds, 'needsEditor.questions.place_needs'],
	[QUESTIONS_PLACE.beforeProposal, 'needsEditor.questions.place_proposal'],
];

export const roundsShown = (): number => questionRoundsOf(snapshotShown().settings);

/** The questions as they are on the screen, saved or not. */
export function questionTextsShown(): string[] {
	const { guiding } = getPlan();
	const saved = guiding.map((q) => fieldValue(`${q.statementId}:text`, q.statement));

	return [...saved, ...getVisibleNewCards(guiding).map(({ text }) => text)].filter(
		(text) => text.trim() !== '',
	);
}

function roundsButton(by: 1 | -1): m.Vnode {
	const next = roundsShown() + by;
	const atEnd = next < 0 || next > MAX_QUESTION_ROUNDS;

	return m(
		'button.stepper__button',
		{
			type: 'button',
			// kept in the tab order at the end of the range, so the keyboard does not lose its place
			'aria-disabled': atEnd ? 'true' : undefined,
			'aria-label': t(by > 0 ? 'needsEditor.questions.more' : 'needsEditor.questions.fewer'),
			'data-by': by,
			onclick: () => {
				if (!atEnd) commitQuestionRounds(next);
			},
		},
		by > 0 ? '+' : '−',
	);
}

function roundsControl(rounds: number): m.Vnode {
	return m('.time-setting', { 'data-time': 'question-rounds' }, [
		m('.time-setting__words', [
			m('p.time-setting__label', { id: ROUNDS_LABEL_ID }, t('needsEditor.questions.rounds')),
			rounds === 0
				? m('p.time-setting__help', { role: 'status' }, t('needsEditor.questions.rounds_none'))
				: null,
			fieldError(QUESTION_ROUNDS_KEY),
		]),
		m('.stepper', { role: 'group', 'aria-labelledby': ROUNDS_LABEL_ID }, [
			roundsButton(-1),
			m('output.stepper__value', { 'data-testid': 'question-rounds' }, rounds),
			roundsButton(1),
		]),
	]);
}

function questionList(rounds: number): m.Vnode {
	const { guiding } = getPlan();
	const ids = guiding.map((q) => q.statementId);
	const extra = getVisibleNewCards(guiding);
	const ready = guidingQuestionsOf(snapshotShown()).length;
	const tooFew = !ownQuestionsOn() && ready < rounds;

	return m('section.needs-questions', { 'aria-labelledby': 'needs-questions-title' }, [
		m(
			'h3.needs-questions__title',
			{ id: 'needs-questions-title' },
			t('needsEditor.questions.list'),
		),
		m('ul.plan__list', reorder.listAttrs(), [
			...guiding.map((q, i) => renderGuidingCard(q, i, ids, { noHint: true })),
			...extra.map((card, i) => renderNewCard(card, guiding.length + i)),
		]),
		guiding.length + extra.length < MAX_QUESTIONS
			? m(
					'button.plan__add',
					{ type: 'button', 'data-action': 'add-question', onclick: addNewCard },
					m('span.plan__add-label', t('plan.add')),
				)
			: null,
		tooFew
			? m(
					'p.needs-questions__few',
					{ role: 'status', 'data-testid': 'questions-too-few' },
					t('needsEditor.questions.too_few', { k: ready, n: rounds }),
				)
			: null,
		fieldError('order'),
	]);
}

function placeControl(): m.Vnode {
	const current = questionsPlaceOf(snapshotShown().settings);

	return m('fieldset.table-settings.needs-questions__place', [
		m('legend.table-settings__legend', t('needsEditor.questions.place')),
		m(
			'.table-settings__choices',
			PLACES.map(([place, labelKey]) => {
				const id = `${PLACE_NAME}-${place}`;

				return m('.table-settings__choice', { key: place }, [
					m('input.table-settings__radio', {
						id,
						type: 'radio',
						name: PLACE_NAME,
						value: place,
						checked: current === place,
						'data-testid': id,
						onchange: () => commitQuestionsPlace(place),
					}),
					m('label.table-settings__label', { for: id }, t(labelKey)),
				]);
			}),
		),
	]);
}

export function renderQuestionsStep(): m.Children {
	const rounds = roundsShown();

	return stepFrame(t('needsEditor.questions.title'), t('needsEditor.questions.lead'), [
		roundsControl(rounds),
		rounds > 0
			? [
					questionList(rounds),
					m(OwnQuestionsSwitch, {
						scope: 'plan',
						on: ownQuestionsOn(),
						helpKey: 'needsEditor.questions.own_help',
						onChange: commitOwnQuestions,
					}),
					fieldError(OWN_QUESTIONS_KEY),
					placeControl(),
				]
			: null,
	]);
}
