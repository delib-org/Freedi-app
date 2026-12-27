import m from 'mithril';
import '@/styles/needs/score.scss';
import { t } from '@/lib/i18n';
import { scoreShare, scoreText } from '@/lib/needs/consensusView';
import type { ScoredProposal } from '@/lib/needs/consensusView';
import { faceSplit } from './FaceSplit';

/**
 * How the class rated one proposal: the agreement score as a number and on a line from -100 to
 * 100, how many rated, and how the five faces split. Without enough ratings there is no score.
 */

/** The number alone, with its name. */
export function scoreNumber(score: number): m.Vnode {
	return m('p.needs-score__number', { 'data-testid': 'score-number' }, [
		m('span.needs-score__label', t('needs.results.score')),
		m('bdi.needs-score__value', { dir: 'ltr' }, scoreText(score)),
	]);
}

/** The line: empty at 0 in the middle, filled toward the side the score is on. */
function scoreLine(score: number): m.Vnode {
	const amount = Math.abs(scoreShare(score) - 0.5) * 2;

	return m(
		'.needs-score__line',
		{
			class: score < 0 ? 'needs-score__line--minus' : '',
			style: { '--amount': String(amount) },
			'aria-hidden': 'true',
		},
		m('span'),
	);
}

export const ratedLine = ({ n, N }: Pick<ScoredProposal, 'n' | 'N'>): m.Vnode =>
	m('p.needs-score__rated', { 'data-testid': 'score-rated' }, t('needs.results.rated', { n, N }));

export function scoreBlock(proposal: ScoredProposal): m.Vnode {
	const { score } = proposal;

	return m('.needs-score', { 'data-testid': 'score-block' }, [
		score === null
			? m('p.needs-score__none', { 'data-testid': 'score-none' }, t('needs.results.too_few'))
			: [scoreNumber(score), scoreLine(score)],
		ratedLine(proposal),
		faceSplit(proposal.faces),
	]);
}
