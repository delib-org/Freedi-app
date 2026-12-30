import m from 'mithril';
import type { ClassNeedsGame, GameGroup, NeedsResults } from '@freedi/shared-types';
import '@/styles/needs/results.scss';
import { everyChange } from '@/components/needs/tick';
import { WinnerReason } from '@/components/needs/WinnerReason';
import { serverNow } from '@/lib/classroom/serverClock';
import { classState } from '@/lib/classroom/classState';
import { t } from '@/lib/i18n';
import { consensusOf } from '@/lib/needs/consensusView';
import { needsStore } from '@/lib/needs/gameListeners';
import { revealOf } from '@/lib/needs/podiumReveal';
import { groupName, groupOf, membersOf } from '@/lib/needs/groups';
import { groupNames, needsWonBy, talkNeedOf } from '@/lib/needs/resultsView';
import { getUserState } from '@/lib/user';
import { watchTableRoster } from '../../c2/rosterWatch';
import type { TableRosterWatch } from '../../c2/rosterWatch';
import { consensusResults } from '../consensusResults';
import { NeedsFrame } from '../NeedsFrame';
import type { NeedsStepAttrs } from '../stepScreen';

/** Step 9 (S9): how the group did, which needs it won, and what the class talks about now. */

/** Who sits in my group. A phone may read the names of its own group only. */
function mates(roster: TableRosterWatch, tableId: string): m.Children {
	if (!roster.ready || classState.table?.tableId !== tableId) return null;
	const names = membersOf(classState.table, roster.subs, getUserState().user?.uid)
		.map(({ name, isMe }) => (isMe ? `${name} ${t('table.you')}` : name))
		.join(', ');

	return m('p.needs-result__line', { dir: 'auto', 'data-testid': 'result-members' }, names);
}

function place(
	results: NeedsResults,
	{ tableId, nameIndex }: GameGroup,
	roster: TableRosterWatch,
): m.Children {
	const mine = results.order.find((one) => one.tableId === tableId);
	if (!mine || results.basis === 'none') return null;
	const won = results.winnerIds.includes(tableId);

	return m('section.needs-result', { 'data-testid': 'result-place' }, [
		m('p.needs-result__small', t('needs.ours.title', { group: groupName(nameIndex) })),
		mates(roster, tableId),
		m(
			'p.needs-result__big',
			won
				? t('needs.results.won')
				: t('needs.results.place', { n: mine.place, total: results.order.length }),
		),
	]);
}

/** For the winners only: why it was their proposal, and what it answers. */
function reason(game: ClassNeedsGame, results: NeedsResults, { tableId }: GameGroup): m.Children {
	if (!results.winnerIds.includes(tableId)) return null;
	const answered = results.winners?.find((one) => one.tableId === tableId)?.answered;

	return m('section.needs-result', m(WinnerReason, { needs: game.needs, answered, mine: true }));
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

interface ResultsState {
	roster: TableRosterWatch;
	stop: () => void;
}

export const Results: m.Component<NeedsStepAttrs, ResultsState> = {
	oninit({ attrs, state }) {
		state.roster = watchTableRoster(attrs.main.statementId);
	},
	oncreate({ state }) {
		// The place rises when the drums end, and no message comes at that moment.
		state.stop = everyChange(
			() => String(needsStore.game && revealOf(needsStore.game, serverNow()).rolling?.place),
			m.redraw,
		);
	},
	onremove({ state }) {
		state.stop();
		state.roster.stop();
	},
	view({ attrs: { game }, state }) {
		state.roster.sync(classState.mySubscription?.tableId);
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
			const names = group ? mates(state.roster, group.tableId) : null;

			return m(
				NeedsFrame,
				{ game },
				consensusResults({ ...game, results }, consensus, group, names),
			);
		}

		return m(
			NeedsFrame,
			{ game },
			m('.needs-results', [
				group ? place(results, group, state.roster) : null,
				group ? reason(game, results, group) : null,
				group ? champion(game, results, group) : null,
				classLines(game, results),
			]),
		);
	},
};
