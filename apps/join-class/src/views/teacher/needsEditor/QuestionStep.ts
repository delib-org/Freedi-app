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
} from '../planController';
import { MAX_QUESTION_LENGTH } from '../planHelpers';
import { challengeField } from '../PlanPartQuestion';
import { goToStep } from './editorState';
import { stepFrame } from './stepFrame';

/** Step 1, "השאלה": the question the class plays on, with three ideas for an empty page. */

const IDEA_KEYS = ['needsEditor.idea1', 'needsEditor.idea2', 'needsEditor.idea3'] as const;
const QUESTION_ROWS = 3;

/** The question as it is on the screen, saved or not. */
export function questionShown(challenge: Statement | undefined): string {
	return challenge
		? fieldValue(`${challenge.statementId}:text`, challenge.statement)
		: fieldValue(CHALLENGE_NEW_KEY, '');
}

function takeIdea(challenge: Statement | undefined, idea: string): void {
	if (!challenge) {
		onInput(CHALLENGE_NEW_KEY, idea, MAX_QUESTION_LENGTH);
		commitNewChallenge();

		return;
	}
	onInput(`${challenge.statementId}:text`, idea, MAX_QUESTION_LENGTH);
	commitQuestionText(challenge.statementId, challenge.statement);
}

/** Only while there is nothing of her own to lose: an empty field, or one of the ideas as it is. */
function renderIdeas(challenge: Statement | undefined): m.Children {
	const shown = questionShown(challenge).trim();
	const ideas = IDEA_KEYS.map((key) => t(key));
	if (shown !== '' && !ideas.includes(shown)) return null;

	return m('.needs-ideas', { role: 'group', 'aria-labelledby': 'needs-ideas-title' }, [
		m('p.needs-ideas__title', { id: 'needs-ideas-title' }, t('needsEditor.ideas')),
		m(
			'.needs-ideas__list',
			ideas.map((idea) =>
				m(
					'button.needs-ideas__idea',
					{
						key: idea,
						type: 'button',
						disabled: getCreatingChallenge() !== null,
						'aria-pressed': idea === shown ? 'true' : 'false',
						onclick: () => takeIdea(challenge, idea),
					},
					idea,
				),
			),
		),
	]);
}

export function renderQuestionStep(challenge: Statement | undefined): m.Children {
	return stepFrame(t('needsEditor.question.title'), t('needsEditor.question.lead'), [
		challengeField({
			challenge,
			onNext: () => goToStep('sides'),
			placeholder: t('needsEditor.question.placeholder'),
			rows: QUESTION_ROWS,
		}),
		renderIdeas(challenge),
	]);
}
