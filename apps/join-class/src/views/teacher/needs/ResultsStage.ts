import m from 'mithril';
import type { ClassNeedsGame, NeedsResults } from '@freedi/shared-types';
import '@/styles/needs/class-needs.scss';
import '@/styles/needs/class-results.scss';
import { everyChange } from '@/components/needs/tick';
import { WinnerReason } from '@/components/needs/WinnerReason';
import { serverNow } from '@/lib/classroom/serverClock';
import { playDrumRoll } from '@/lib/drumRoll';
import { t } from '@/lib/i18n';
import { consensusOf } from '@/lib/needs/consensusView';
import { needsStore } from '@/lib/needs/gameListeners';
import { hasFailedWork } from '@/lib/needs/gameState';
import { proposalOf } from '@/lib/needs/groupProposals';
import { ROLL_MS, revealOf } from '@/lib/needs/podiumReveal';
import { percent, sentText } from '@/lib/needs/proposalView';
import { groupNames, talkNeedOf, topNeeds } from '@/lib/needs/resultsView';
import { consensusStage } from './ConsensusStage';
import { AllProposals } from './AllProposals';
import { membersLine } from './groupMembers';
import { meter } from './ProposalStage';
import type { StageAttrs } from './stages';

/** Step 9 on the stage: the winner, the class's goal, the champions, and what to talk about. */

const TOP_NEEDS = 5;

/** The number of needs is on the screen; the two lists open on a tap, so the winner stays large. */
function whyWon(game: ClassNeedsGame, results: NeedsResults, tableId: string): m.Children {
	const answered = results.winners?.find((one) => one.tableId === tableId)?.answered;
	const reason = m(WinnerReason, { needs: game.needs, answered, mine: false });
	if (!answered) return reason;

	return m('details.needs-winner__why', { 'data-testid': 'stage-why' }, [
		m('summary', t('needs.ours.answers', { n: answered.length, total: game.needs.length })),
		reason,
	]);
}

function winner(game: ClassNeedsGame, results: NeedsResults): m.Vnode {
	const { winnerIds } = results;
	if (winnerIds.length === 0) {
		return m('.needs-winner', m('p.needs-winner__label', t('needs.results.no_winner')));
	}

	return m('.needs-winner', { 'data-testid': 'stage-winner' }, [
		m('p.needs-winner__label', t('needs.results.winner')),
		m('p.needs-winner__name', groupNames(game, winnerIds)),
		winnerIds.map((tableId) =>
			m('.needs-winner__group', { key: tableId }, [
				m('p.needs-winner__members', [
					winnerIds.length > 1 ? `${groupNames(game, [tableId])}: ` : null,
					membersLine({ tableId }),
				]),
				m('p.needs-winner__text', { dir: 'auto' }, sentText(proposalOf(tableId))),
				whyWon(game, results, tableId),
			]),
		),
	]);
}

function goal({ goal: { share, best, reached } }: NeedsResults): m.Vnode {
	return m('.needs-goal', { 'data-testid': 'stage-goal' }, [
		m('p.needs-goal__label', t('needs.stage.goal', { n: percent(share) })),
		m(
			'p.needs-goal__verdict',
			t(reached ? 'needs.results.reached' : 'needs.results.not_reached', { n: percent(best) }),
		),
		meter(best),
	]);
}

function champions(game: ClassNeedsGame, results: NeedsResults): m.Children {
	const rows = topNeeds(game, TOP_NEEDS).filter(({ needId }) => results.champions[needId]);
	if (rows.length === 0) return null;

	return [
		m('p.needs-goal__label', t('needs.results.champions')),
		m(
			'ul.needs-champions',
			{ 'data-testid': 'stage-champions' },
			rows.map(({ needId, text }) =>
				m('li.needs-board__card', { key: needId }, [
					m('span.needs-board__number', needId.slice(1)),
					m('span.needs-board__text', { dir: 'auto' }, text),
					m(
						'span.needs-champions__groups',
						results.champions[needId].map((tableId) =>
							m('span.needs-champions__group', { key: tableId }, [
								m('strong.needs-champions__name', groupNames(game, [tableId])),
								membersLine({ tableId }),
							]),
						),
					),
				]),
			),
		),
	];
}

function talk(game: ClassNeedsGame, results: NeedsResults): m.Children {
	const need = talkNeedOf(game, results);
	if (!need) return null;

	return m('.needs-talk', { 'data-testid': 'stage-talk' }, [
		m('p.needs-talk__label', t('needs.results.talk_label')),
		m('p.needs-talk__question', [`${t('needs.results.talk_question')} `, m('bdi', need.text)]),
	]);
}

interface ResultsState {
	/** How many places were open when this screen last looked. */
	shown: number;
	stop: () => void;
}

const placesOpen = (game: ClassNeedsGame): number => game.podium?.shown ?? 0;

export const ResultsStage: m.Component<StageAttrs, ResultsState> = {
	oninit({ attrs, state }) {
		state.shown = placesOpen(attrs.game);
	},
	oncreate({ state }) {
		// The place rises when the drums end, and no message comes at that moment.
		state.stop = everyChange(
			() => String(needsStore.game && revealOf(needsStore.game, serverNow()).rolling?.place),
			m.redraw,
		);
	},
	onupdate({ attrs: { game }, state }) {
		const before = state.shown;
		state.shown = placesOpen(game);
		const { rolling } = revealOf(game, serverNow());
		// Only for a press seen here: a screen that opens in the middle stays quiet.
		if (state.shown > before && rolling && game.podium) {
			playDrumRoll(game.podium.at + ROLL_MS - serverNow(), rolling.place === 1);
		}
	},
	onremove({ state }) {
		state.stop();
	},
	view({ attrs: { game } }) {
		const { results } = game;
		if (!results) {
			return m(
				'p.needs-big',
				{ role: 'status' },
				t(hasFailedWork(game) ? 'needs.bar.failed' : 'needs.results.computing'),
			);
		}
		const consensus = consensusOf(results);
		if (consensus) return consensusStage({ ...game, results }, consensus);

		return [
			m('.needs-split', [
				m('.needs-split__side', [winner(game, results), goal(results)]),
				m('.needs-split__side', [champions(game, results), talk(game, results)]),
			]),
			// Outside the columns: a row across them would keep an empty third one open.
			m(AllProposals, { game }),
		];
	},
};
