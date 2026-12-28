import m from 'mithril';
import type { ClassNeedsGame, NeedsConsensus, NeedsResults } from '@freedi/shared-types';
import '@/styles/needs/class-needs.scss';
import '@/styles/needs/class-results.scss';
import '@/styles/needs/class-consensus.scss';
import { ratedLine, scoreBlock } from '@/components/needs/ScoreBlock';
import { t } from '@/lib/i18n';
import { consensusView, scoreText } from '@/lib/needs/consensusView';
import type { ConsensusView, ScoredProposal } from '@/lib/needs/consensusView';
import { proposalOf } from '@/lib/needs/groupProposals';
import { sentText } from '@/lib/needs/proposalView';
import { membersLine } from './groupMembers';
import { needsByPoints } from './ProposalStage';

/**
 * Step 9 on the stage of a game that rates (T9): the winning proposal, or the leading ones as
 * equals, or that the class does not agree yet. Each with its score, how many rated and how the
 * faces split. Then the class goal, the question to talk about and the other proposals.
 */

const OUTCOME_TITLE = {
	winner: 'needs.results.winner',
	leading: 'needs.results.leading',
	none: 'needs.results.none',
	unranked: 'needs.results.too_few',
} as const;

function topCard(proposal: ScoredProposal): m.Vnode {
	return m('li.needs-agreed__card', { key: proposal.tableId, 'data-testid': 'stage-top' }, [
		m('p.needs-agreed__group', [proposal.group, membersLine(proposal)]),
		m('p.needs-agreed__text', { dir: 'auto' }, proposal.text),
		scoreBlock(proposal),
	]);
}

function tops({ outcome, top }: ConsensusView): m.Vnode {
	return m('section.needs-agreed', { 'data-testid': 'stage-outcome', 'data-outcome': outcome }, [
		m('h2.needs-agreed__title', t(OUTCOME_TITLE[outcome])),
		top.length > 0
			? m(
					'ul.needs-agreed__cards',
					{ class: top.length > 1 ? 'needs-agreed__cards--equals' : '' },
					top.map(topCard),
				)
			: null,
	]);
}

function goal({ goalReached }: ConsensusView): m.Vnode {
	return m('.needs-goal', { 'data-testid': 'stage-goal' }, [
		m('p.needs-goal__label', t('needs.stage.goal_agree')),
		m(
			'p.needs-goal__verdict',
			t(goalReached ? 'needs.results.reached_agree' : 'needs.results.not_reached_agree'),
		),
	]);
}

function talk(): m.Vnode {
	return m('.needs-talk', { 'data-testid': 'stage-talk' }, [
		m('p.needs-talk__label', t('needs.results.talk_title')),
		m('p.needs-talk__question', t('needs.results.talk_agree')),
	]);
}

/** The other proposals, by score; those without enough ratings come last, with no score. */
function others({ others: rows, top }: ConsensusView): m.Children {
	if (rows.length === 0) return null;

	return m('section.needs-others', { 'data-testid': 'stage-others' }, [
		// With no proposal on top these are all of them, not "the others".
		m('h2.needs-goal__label', t(top.length > 0 ? 'needs.results.others' : 'needs.texts.proposals')),
		m(
			'ul.needs-others__rows',
			rows.map((row) =>
				m('li.needs-others__row', { key: row.tableId }, [
					m('span.needs-others__words', [
						m('strong', [row.group, membersLine(row)]),
						m('span.needs-others__text', { dir: 'auto' }, row.text),
					]),
					m('span.needs-others__numbers', [
						row.score === null
							? m('strong', t('needs.results.too_few'))
							: m('bdi.needs-others__score', { dir: 'ltr' }, scoreText(row.score)),
						ratedLine(row),
					]),
				]),
			),
		),
	]);
}

export function consensusStage(
	game: ClassNeedsGame & { results: NeedsResults },
	consensus: NeedsConsensus,
): m.Vnode {
	const view = consensusView(game, consensus, (tableId) => sentText(proposalOf(tableId)));

	return m('.needs-split.needs-split--results', [
		m('.needs-split__side', [tops(view), goal(view)]),
		m('.needs-split__side', [talk(), others(view), needsByPoints(game)]),
	]);
}
