import m from 'mithril';
import { NEEDS_STEP_KEY, usesRating } from '@freedi/shared-types';
import type { ClassNeedsGame } from '@freedi/shared-types';
import { t } from '@/lib/i18n';
import { stepAt } from '@/lib/needs/gameState';
import { proposalOf } from '@/lib/needs/groupProposals';
import { stageCounts } from '@/lib/needs/stageCounts';
import { consensusOf, scoreText } from '@/lib/needs/consensusView';
import { PROPOSAL_STATE_KEY, markCounts, proposalStateOf } from '@/lib/needs/teacherProposals';

/**
 * One group's proposal in a game that rates, for the teacher's private pages: its state, how
 * many ratings it has and what the class marked as missing. Numbers only: no score and no face
 * before the results.
 */

/** "12 ratings", while the class rates; null at every other step and for a text out of play. */
export function ratingsLine(game: ClassNeedsGame, tableId: string): string | null {
	if (stepAt(game)?.key !== NEEDS_STEP_KEY.rate) return null;
	const n = stageCounts.rating?.ratingsByTable[tableId];
	if (n === undefined) return null;

	return n === 1 ? t('needs.sheet.ratings_one') : t('needs.sheet.ratings', { n });
}

export function stateLabel(tableId: string): string {
	return t(PROPOSAL_STATE_KEY[proposalStateOf(proposalOf(tableId))]);
}

function marks(game: ClassNeedsGame, tableId: string): m.Children {
	if (stepAt(game)?.key !== NEEDS_STEP_KEY.rate) return null;
	const rows = markCounts(proposalOf(tableId), game.needs);
	if (rows.length === 0) return null;

	return [
		m('p.needs-sheet__label', t('needs.sheet.marks')),
		m(
			'ul.needs-sheet__marks',
			{ 'data-testid': 'sheet-marks' },
			rows.map(({ needId, text, students }) =>
				m('li', { key: needId }, [
					m('strong', m('bdi', String(students))),
					m('span', { dir: 'auto' }, text),
				]),
			),
		),
	];
}

/**
 * Beside a text on the private page: the state, how many ratings, and from the results the score.
 * `withState` is off where the list says the state itself.
 */
export function textFacts(game: ClassNeedsGame, tableId: string, withState = true): m.Children {
	if (!usesRating(game.plan)) return null;
	const ratings = ratingsLine(game, tableId);
	const result = consensusOf(game.results)?.proposals.find((one) => one.tableId === tableId);
	// A signed number keeps its sign in front, in a line that runs right to left too.
	const score = result?.ranked
		? [`${t('needs.results.score')} `, m('bdi', { dir: 'ltr' }, scoreText(result.score ?? 0))]
		: null;
	const parts = [withState ? stateLabel(tableId) : null, ratings, score].filter(Boolean);
	if (parts.length === 0) return null;

	return m(
		'span.needs-texts__facts',
		{ 'data-testid': 'texts-facts' },
		parts.flatMap((part, i) => (i === 0 ? [part] : [' · ', part])),
	);
}

/** The proposal's part of the group sheet. The text itself is on "what they wrote". */
export function proposalFacts(game: ClassNeedsGame, tableId: string): m.Children {
	if (!usesRating(game.plan) || game.stepIndex < stepIndexOf(game, NEEDS_STEP_KEY.groupProposal)) {
		return null;
	}
	const ratings = ratingsLine(game, tableId);

	return m('.needs-sheet__proposal', { 'data-testid': 'sheet-proposal' }, [
		m('p.needs-sheet__state', { 'data-testid': 'sheet-state' }, [
			m('strong', stateLabel(tableId)),
			ratings ? ` · ${ratings}` : null,
		]),
		marks(game, tableId),
	]);
}

const stepIndexOf = ({ plan }: ClassNeedsGame, key: string): number =>
	plan.steps.findIndex((step) => step.key === key);
