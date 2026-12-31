import m from 'mithril';
import '@/styles/needs/improve.scss';
import { t } from '@/lib/i18n';
import type { ClassGroupProposal, ClassNeedsGame } from '@freedi/shared-types';
import { classMarks } from '@/lib/needs/proposalNotes';
import type { ClassMarks } from '@/lib/needs/proposalNotes';
import { scoreText } from '@/lib/needs/consensusView';

/** What a group reads about its text in a game that rates: its state, and what the class misses. */

/** The lines about the text: which one the class gets, not a proposal yet, unsent changes. */
export function proposalNoteLines(keys: readonly string[]): m.Children {
	if (keys.length === 0) return null;

	return m(
		'.needs-notes',
		{ role: 'status', 'data-testid': 'ours-notes' },
		keys.map((key) => m('p.needs-notes__line', { key, 'data-note': key }, t(key))),
	);
}

/** The score so far, the same number as on the podium, and how many students it comes from. */
function scorePanel({ pending, raters, score }: ClassMarks): m.Children {
	if (pending || raters === null) return null;

	return m('section.needs-marks', { 'data-testid': 'score-panel' }, [
		m('h2.needs-marks__title', t('needs.improve.score_title')),
		score === null
			? m('p.needs-marks__none', t('needs.improve.score_few'))
			: m('p.needs-marks__score', m('bdi', { dir: 'ltr' }, scoreText(score))),
		m('p.needs-marks__none', t('needs.improve.raters', { n: raters })),
		score === null ? null : m('p.needs-marks__none', t('needs.improve.score_scale')),
	]);
}

/** What classmates wrote would make it better. Never who. */
function commentsPanel({ comments }: ClassMarks): m.Children {
	if (comments.length === 0) return null;

	return m('section.needs-marks', { 'data-testid': 'comments-panel' }, [
		m('h2.needs-marks__title', t('needs.improve.comments')),
		m(
			'ul.needs-marks__rows',
			comments.map((text) => m('li.needs-marks__comment', { dir: 'auto' }, text)),
		),
	]);
}

/** "What the class misses in your proposal": per need, how many students. Never who. */
export function marksPanel(marks: ClassMarks): m.Vnode {
	const body = (): m.Children => {
		if (marks.pending) return m('p.needs-marks__none', t('needs.improve.loading'));
		if (marks.rows.length === 0) return m('p.needs-marks__none', t('needs.improve.none'));

		return m(
			'ul.needs-marks__rows',
			marks.rows.map(({ need, students }) =>
				m('li.needs-marks__row', { key: need.needId, 'data-testid': 'marks-row' }, [
					m('bdi.needs-marks__count', { 'aria-hidden': 'true' }, String(students)),
					m(
						'span.needs-marks__text',
						{ dir: 'auto' },
						t('needs.improve.row', { n: students, need: need.text }),
					),
				]),
			),
		);
	};

	return m('section.needs-marks', { 'data-testid': 'marks-panel' }, [
		m('h2.needs-marks__title', t('needs.improve.title')),
		body(),
	]);
}

/** The improve part: what the class misses in the text, or why this group has no such list. */
export function improveLead(proposal: ClassGroupProposal | null, game: ClassNeedsGame): m.Children {
	const marks = classMarks(proposal, game);

	return [
		marks
			? [scorePanel(marks), marksPanel(marks), commentsPanel(marks)]
			: m('p.needs-panel', { 'data-testid': 'rate-ours-out' }, t('needs.rate.ours_out')),
		marks ? m('p.needs-lead.needs-lead--small', t('needs.improve.restart')) : null,
	];
}
