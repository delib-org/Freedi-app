import m from 'mithril';
import { groupQuestionOf, guidingRoundOf, isQuestionHidden } from '@freedi/shared-types';
import type { ClassNeedsGame, ClassTable } from '@freedi/shared-types';
import '@/styles/needs/questions.scss';
import { t } from '@/lib/i18n';

/** The question on the group's table. It never says who chose or wrote it. */

/** "Round 2 of 3"; a single round needs no count. */
export function roundLine(game: ClassNeedsGame): string | null {
	const now = guidingRoundOf(game);

	return now && now.max > 1 ? t('needs.questions.round', { n: now.round + 1, max: now.max }) : null;
}

function noteKey(game: ClassNeedsGame, table: ClassTable, auto: boolean): string | null {
	if (isQuestionHidden(game, table)) return 'needs.questions.replaced';

	return auto ? 'needs.questions.auto' : null;
}

export function questionCard(game: ClassNeedsGame, table: ClassTable): m.Children {
	const question = groupQuestionOf(game, table);
	if (!question) return null;
	const note = noteKey(game, table, question.auto);
	const label = [t('turn.question_label'), roundLine(game)].filter(Boolean).join(' · ');

	return m('section.needs-asked', { role: 'status', 'data-testid': 'group-question' }, [
		m('p.needs-asked__label', label),
		m('h1.needs-asked__text', { dir: 'auto' }, question.text),
		note ? m('p.needs-asked__note', t(note)) : null,
	]);
}
