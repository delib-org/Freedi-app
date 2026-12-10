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

/** "1. The question": the question to solve (the only required field), then the
 *  introduction, closed until the teacher wants it. */

const FIRST_TABLE_QUESTION = '.plan__tables .plan-card__text';

/** Enter in the question moves on: to the first investigation question (a new one when there is none). */
function moveToTableQuestions(hasQuestions: boolean, addFirst: () => void): void {
	if (!hasQuestions) {
		addFirst();

		return;
	}
	document.querySelector<HTMLElement>(FIRST_TABLE_QUESTION)?.focus();
}

export interface QuestionPartAttrs {
	challenge: Statement | undefined;
	hasTableQuestions: boolean;
	addTableQuestion: () => void;
}

function challengeField(a: QuestionPartAttrs): m.Vnode {
	const label = t('plan.challenge.title');
	const next = (): void => moveToTableQuestions(a.hasTableQuestions, a.addTableQuestion);
	const common = {
		label,
		placeholder: t('plan.challenge.placeholder'),
		max: MAX_QUESTION_LENGTH,
		className: 'plan-card__text plan-card__text--challenge',
	};
	const { challenge } = a;
	if (challenge) {
		const key = `${challenge.statementId}:text`;

		return m('.plan-card__main', [
			field({
				...common,
				key,
				value: fieldValue(key, challenge.statement),
				onValue: (v) => onInput(key, v, MAX_QUESTION_LENGTH),
				onCommit: () => commitQuestionText(challenge.statementId, challenge.statement),
				onEnter: () => {
					commitQuestionText(challenge.statementId, challenge.statement);
					next();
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
				next();
			},
		}),
		fieldError(CHALLENGE_NEW_KEY),
	]);
}

export function renderQuestionPart(a: QuestionPartAttrs): m.Vnode {
	const missing = !a.challenge && getCreatingChallenge() === null;

	return renderPart('question', missing ? 'missing' : null, [
		m(
			'div.plan__challenge',
			{
				class: a.challenge ? '' : 'plan__challenge--missing',
				oncreate: focusChallengeFromRoute,
			},
			[
				subHead('plan-challenge-title', t('plan.challenge.title'), t('plan.challenge.help')),
				m('.plan-card.plan-card--challenge', challengeField(a)),
			],
		),
		m(PlanIntro),
	]);
}
