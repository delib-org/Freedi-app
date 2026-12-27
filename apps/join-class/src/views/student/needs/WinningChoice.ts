import m from 'mithril';
import '@/styles/needs/results.scss';
import { scoreNumber } from '@/components/needs/ScoreBlock';
import { t } from '@/lib/i18n';
import { needsStore } from '@/lib/needs/gameListeners';
import { winningChoices } from '@/lib/needs/resultsView';

/** A game that compared: how much of the class's needs the choice answers. */
const share = (percent: number): m.Children => [
	m('p.needs-result__big', { 'data-testid': 'ended-share' }, m('bdi', `${percent}%`)),
	m('p.needs-result__line', t('needs.results.of_needs')),
];

/** After a needs game ended: what the class chose, and how much of its needs that answers. */
export const WinningChoice: m.Component<{ mainId: string }> = {
	view({ attrs: { mainId } }) {
		const { game } = needsStore;
		const choices = game?.mainId === mainId ? winningChoices(game) : [];
		if (choices.length === 0) return null;

		return m('.needs-results', { 'data-testid': 'ended-choice' }, [
			choices.map(({ tableId, text, percent, score }) =>
				m('section.needs-result', { key: tableId }, [
					m('h2.needs-result__small', t('needs.results.winner')),
					m('p.needs-result__text', { dir: 'auto' }, text),
					score === undefined ? share(percent) : scoreNumber(score),
				]),
			),
		]);
	},
};
