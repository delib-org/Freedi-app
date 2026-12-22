import m from 'mithril';
import type { Statement } from '@freedi/shared-types';
import { t } from '@/lib/i18n';
import {
	CHALLENGE_NEW_KEY,
	commitNewChallenge,
	commitQuestionText,
	fieldValue,
	getCreatingChallenge,
	onInput,
} from './planController';
import { MAX_QUESTION_LENGTH } from './planHelpers';
import { focusChallengeFromRoute } from './PlanChallengeWarning';
import { field, fieldError } from './planFields';
import { PlanIntro } from './PlanIntro';
import { renderPart } from './planParts';
import { subHead } from './planSectionHead';

/** "The question": the question to solve (the only required field of today's game), then the
 *  introduction, closed until the teacher wants it. The needs game's first step uses the same field. */

const FIRST_TABLE_QUESTION = '.plan__tables .plan-card__text';

/** Enter in the question moves on: to the first investigation question (a new one when there is none). */
function moveToTableQuestions(hasQuestions: boolean, addFirst: () => void): void {
	if (!hasQuestions) {
		addFirst();

		return;
	}
	document.querySelector<HTMLElement>(FIRST_TABLE_QUESTION)?.focus();
}

export interface ChallengeFieldAttrs {
	challenge: Statement | undefined;
	/** Enter saves the question and moves on. */
	onNext: () => void;
	placeholder?: string;
	/** A box of this many rows instead of one line. */
	rows?: number;
}

/** The game's question: the saved one, or the box that creates it. */
export function challengeField({ challenge, onNext, ...shape }: ChallengeFieldAttrs): m.Vnode {
	const common = {
		label: t('plan.challenge.title'),
		placeholder: shape.placeholder ?? t('plan.challenge.placeholder'),
		max: MAX_QUESTION_LENGTH,
		rows: shape.rows,
		className: 'plan-card__text plan-card__text--challenge',
	};
	if (challenge) {
		const key = `${challenge.statementId}:text`;
		const commit = (): void => commitQuestionText(challenge.statementId, challenge.statement);

		return m('.plan-card__main', [
			field({
				...common,
				key,
				value: fieldValue(key, challenge.statement),
				onValue: (v) => onInput(key, v, MAX_QUESTION_LENGTH),
				onCommit: commit,
				onEnter: () => {
					commit();
					onNext();
				},
			}),
			fieldError(key),
		]);
	}

	return m('.plan-card__main', [
		field({
			...common,
			key: CHALLENGE_NEW_KEY,
			value: fieldValue(CHALLENGE_NEW_KEY, ''),
			disabled: getCreatingChallenge() !== null,
			onValue: (v) => onInput(CHALLENGE_NEW_KEY, v, MAX_QUESTION_LENGTH),
			onCommit: commitNewChallenge,
			onEnter: () => {
				commitNewChallenge();
				onNext();
			},
		}),
		fieldError(CHALLENGE_NEW_KEY),
	]);
}

export interface QuestionPartAttrs {
	challenge: Statement | undefined;
	hasTableQuestions: boolean;
	addTableQuestion: () => void;
}

export function renderQuestionPart(a: QuestionPartAttrs): m.Vnode {
	const missing = !a.challenge && getCreatingChallenge() === null;
	const onNext = (): void => moveToTableQuestions(a.hasTableQuestions, a.addTableQuestion);

	return renderPart('question', missing ? 'missing' : null, [
		m(
			'div.plan__challenge',
			{
				class: a.challenge ? '' : 'plan__challenge--missing',
				oncreate: focusChallengeFromRoute,
			},
			[
				subHead('plan-challenge-title', t('plan.challenge.title'), t('plan.challenge.help')),
				m(
					'.plan-card.plan-card--challenge',
					challengeField({ challenge: a.challenge, onNext, rows: 2 }),
				),
			],
		),
		m(PlanIntro),
	]);
}
