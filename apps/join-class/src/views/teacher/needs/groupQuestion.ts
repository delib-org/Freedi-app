import m from 'mithril';
import { QUESTION_SOURCE, groupQuestionOf, guidingRoundOf } from '@freedi/shared-types';
import type { ClassNeedsGame, ClassTable } from '@freedi/shared-types';
import { t } from '@/lib/i18n';
import { hideQuestion, isChangingGroups } from './gameActions';

/** A group's investigation question on the teacher's screens. The class sees them, so never a student's words. */

export const hasQuestion = (game: ClassNeedsGame, table: ClassTable): boolean =>
	groupQuestionOf(game, table) !== null;

/** What a group's card says: that it chooses or chose, then what it talks about. Null at other steps. */
export function questionLine(game: ClassNeedsGame, table: ClassTable): string | null {
	const now = guidingRoundOf(game);
	if (!now) return null;
	const question = groupQuestionOf(game, table);
	if (now.choosing) return t(question ? 'needs.stage.chose' : 'needs.stage.choosing');

	return question?.source === QUESTION_SOURCE.own
		? t('question.add_own')
		: (question?.text ?? null);
}

/** The id of the student's question on the group's table, if one is there now. */
export function ownQuestionOf(game: ClassNeedsGame, table: ClassTable): string | null {
	const question = groupQuestionOf(game, table);

	return question?.source === QUESTION_SOURCE.own ? (question.id ?? null) : null;
}

/** Only for a question a student wrote, and only while the group has it. */
export function hideQuestionButton(game: ClassNeedsGame, table: ClassTable): m.Children {
	const questionId = ownQuestionOf(game, table);
	if (!questionId || game.status === 'ended') return null;

	return m(
		'button.needs-button',
		{
			type: 'button',
			'data-testid': 'hide-question',
			disabled: isChangingGroups(),
			onclick: () => void hideQuestion(game.mainId, table.tableId, questionId),
		},
		t('needs.sheet.hide_question'),
	);
}
