import m from 'mithril';
import type { ClassNeedsGame, NeedsConsensus, NeedsResults } from '@freedi/shared-types';
import '@/styles/needs/class-needs.scss';
import '@/styles/needs/class-results.scss';
import '@/styles/needs/class-consensus.scss';
import { podium } from '@/components/needs/Podium';
import { faceSplit } from '@/components/needs/FaceSplit';
import { ratedLine, scoreNumber } from '@/components/needs/ScoreBlock';
import { serverNow } from '@/lib/classroom/serverClock';
import { t } from '@/lib/i18n';
import { consensusView, scoreText } from '@/lib/needs/consensusView';
import type { ConsensusView, PodiumStep, ScoredProposal } from '@/lib/needs/consensusView';
import { revealOf } from '@/lib/needs/podiumReveal';
import type { PodiumReveal } from '@/lib/needs/podiumReveal';
import { proposalOf } from '@/lib/needs/groupProposals';
import { sentText } from '@/lib/needs/proposalView';
import { membersLine } from './groupMembers';
import { needsByPoints } from './ProposalStage';

/**
 * Step 9 on the stage of a game that rates (T9): the podium, with the winning proposal (or the
 * leading ones as equals) on the first place and the next two beside it, or that the class does not
 * agree yet. Then the class goal, the question to talk about and the other proposals.
 */

const OUTCOME_TITLE = {
	winner: 'needs.results.winner',
	leading: 'needs.results.leading',
	none: 'needs.results.none',
	unranked: 'needs.results.too_few',
} as const;

/** The text and the score. The faces are below, so the whole podium stays in sight. */
function placeCard(proposal: ScoredProposal, place: number): m.Vnode {
	const isFirst = place === 1;

	return m(
		'.needs-agreed__card',
		{
			key: proposal.tableId,
			class: isFirst ? '' : 'needs-agreed__card--next',
			'data-testid': isFirst ? 'stage-top' : 'stage-next',
		},
		[
			m('p.needs-agreed__group', [proposal.group, membersLine(proposal)]),
			m('p.needs-agreed__text', { dir: 'auto' }, proposal.text),
			proposal.score === null ? null : scoreNumber(proposal.score),
			ratedLine(proposal),
		],
	);
}

/** What the class looks at while the places open: the question, the drums, who talks, who won. */
function revealLine({ outcome, top }: ConsensusView, reveal: PodiumReveal): string {
	const { rolling, current, done } = reveal;
	const names = (proposals: readonly ScoredProposal[]): string =>
		proposals.map(({ group }) => group).join(', ');
	if (done) return `${t(OUTCOME_TITLE[outcome])}: ${names(top)}`;
	if (rolling) return t('needs.podium.rolling', { n: rolling.place });

	return current
		? t('needs.podium.explain', { group: names(current.proposals) })
		: t('needs.podium.ready');
}

/** Pieces of confetti over the first place. */
const CONFETTI = Array.from({ length: 40 }, (_, i) => i);

function outcomeSection(view: ConsensusView, reveal: PodiumReveal, opens: boolean): m.Vnode {
	const { outcome } = view;
	const { steps, done } = reveal;

	return m('section.needs-agreed', { 'data-testid': 'stage-outcome', 'data-outcome': outcome }, [
		m('h2.needs-agreed__title', t(done ? OUTCOME_TITLE[outcome] : 'needs.podium.title')),
		// One line all the way, so a reader hears who won too; the eye has the title and the card.
		opens && steps.length > 0
			? m(
					'p.needs-agreed__line',
					{ role: 'status', class: done ? 'visually-hidden' : '', 'data-testid': 'podium-line' },
					revealLine(view, reveal),
				)
			: null,
		podium(steps, placeCard, opens ? reveal : undefined),
		opens && done && steps.length > 0
			? m(
					'.needs-confetti',
					{ 'aria-hidden': 'true' },
					CONFETTI.map((i) => m('i.needs-confetti__piece', { style: { '--i': String(i) } })),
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

/** How the class split over the first place. */
function faces({ top }: ConsensusView): m.Children {
	return top.map((proposal) =>
		m('.needs-goal', { key: proposal.tableId, 'data-testid': 'stage-faces' }, [
			m('p.needs-goal__label', [t('needs.results.faces'), ': ', m('bdi', proposal.group)]),
			faceSplit(proposal.faces),
		]),
	);
}

function talk(): m.Vnode {
	return m('.needs-talk', { 'data-testid': 'stage-talk' }, [
		m('p.needs-talk__label', t('needs.results.talk_title')),
		m('p.needs-talk__question', t('needs.results.talk_agree')),
	]);
}

/** The proposals off the podium, by score; those without enough ratings come last, with no score. */
function others(view: ConsensusView, steps: readonly PodiumStep[]): m.Children {
	const placed = new Set(steps.flatMap(({ proposals }) => proposals.map(({ tableId }) => tableId)));
	const rows = view.others.filter(({ tableId }) => !placed.has(tableId));
	if (rows.length === 0) return null;

	return m('section.needs-others', { 'data-testid': 'stage-others' }, [
		// With no proposal on top these are all of them, not "the others".
		m(
			'h2.needs-goal__label',
			t(steps.length > 0 ? 'needs.results.others' : 'needs.texts.proposals'),
		),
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
	const textOf = (tableId: string): string => sentText(proposalOf(tableId));
	const view = consensusView(game, consensus, textOf);
	const reveal = revealOf(game, serverNow(), textOf);
	const outcome = outcomeSection(view, reveal, game.podium !== undefined);
	// Everything below tells who won, so it waits for the first place.
	if (!reveal.done) return m('.needs-consensus', outcome);
	const { steps } = reveal;

	return m('.needs-consensus', [
		outcome,
		m('.needs-split.needs-split--results', [
			m('.needs-split__side', [talk(), goal(view), faces(view)]),
			m('.needs-split__side', [others(view, steps), needsByPoints(game)]),
		]),
	]);
}
