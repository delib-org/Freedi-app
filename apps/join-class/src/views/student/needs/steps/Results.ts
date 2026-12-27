import m from 'mithril';
import type { ClassNeedsGame, GameGroup, NeedsResults } from '@freedi/shared-types';
import '@/styles/needs/results.scss';
import { classState } from '@/lib/classroom/classState';
import { t } from '@/lib/i18n';
import { consensusOf } from '@/lib/needs/consensusView';
import { groupName, groupOf } from '@/lib/needs/groups';
import { groupNames, needsWonBy, talkNeedOf } from '@/lib/needs/resultsView';
import { consensusResults } from '../consensusResults';
import { NeedsFrame } from '../NeedsFrame';
import type { NeedsStepAttrs } from '../stepScreen';

/** Step 9 (S9): how the group did, which needs it won, and what the class talks about now. */

function place(results: NeedsResults, { tableId, nameIndex }: GameGroup): m.Children {
	const mine = results.order.find((one) => one.tableId === tableId);
	if (!mine || results.basis === 'none') return null;
	const won = results.winnerIds.includes(tableId);

	return m('section.needs-result', { 'data-testid': 'result-place' }, [
		m('p.needs-result__small', t('needs.ours.title', { group: groupName(nameIndex) })),
		m(
			'p.needs-result__big',
			won
				? t('needs.results.won')
				: t('needs.results.place', { n: mine.place, total: results.order.length }),
		),
	]);
}

function champion(game: ClassNeedsGame, results: NeedsResults, { tableId }: GameGroup): m.Children {
	const needs = needsWonBy(game, results, tableId);
	if (needs.length === 0) return null;

	return m('section.needs-result', { 'data-testid': 'result-champion' }, [
		m('p.needs-result__small', t('needs.results.champion')),
		m(
			'ul.needs-result__needs',
			needs.map(({ needId, text }) => m('li', { key: needId, dir: 'auto' }, text)),
		),
	]);
}

function classLines(game: ClassNeedsGame, results: NeedsResults): m.Children {
	const talk = talkNeedOf(game, results);

	return m('section.needs-panel', { 'data-testid': 'result-class' }, [
		m(
			'p.needs-result__line',
			results.winnerIds.length > 0
				? `${t('needs.results.winner')}: ${groupNames(game, results.winnerIds)}`
				: t('needs.results.no_winner'),
		),
		talk
			? m('p.needs-result__line', [
					`${t('needs.results.talk')} `,
					m('strong', { dir: 'auto' }, talk.text),
				])
			: null,
	]);
}

export const Results: m.Component<NeedsStepAttrs> = {
	view({ attrs: { game } }) {
		const { results } = game;
		if (!results) {
			return m(
				NeedsFrame,
				{ game },
				m(
					'.needs-card',
					{ role: 'status', 'data-testid': 'results-wait' },
					m('p.needs-card__title', t('needs.results.computing')),
				),
			);
		}
		const group = groupOf(game, classState.mySubscription?.tableId);
		const consensus = consensusOf(results);
		if (consensus) {
			return m(NeedsFrame, { game }, consensusResults({ ...game, results }, consensus, group));
		}

		return m(
			NeedsFrame,
			{ game },
			m('.needs-results', [
				group ? place(results, group) : null,
				group ? champion(game, results, group) : null,
				classLines(game, results),
			]),
		);
	},
};
