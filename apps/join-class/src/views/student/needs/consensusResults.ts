import m from 'mithril';
import type { ClassNeedsGame, GameGroup, NeedsConsensus, NeedsResults } from '@freedi/shared-types';
import { podium } from '@/components/needs/Podium';
import { ratedLine, scoreBlock, scoreNumber } from '@/components/needs/ScoreBlock';
import { serverNow } from '@/lib/classroom/serverClock';
import { t } from '@/lib/i18n';
import { consensusView, ownResult, podiumOf, scoreText } from '@/lib/needs/consensusView';
import type { ConsensusView, ScoredProposal } from '@/lib/needs/consensusView';
import { groupName } from '@/lib/needs/groups';
import { revealOf } from '@/lib/needs/podiumReveal';
import type { PodiumReveal } from '@/lib/needs/podiumReveal';

/**
 * Step 9 (S9) of a game that rates: what the class agreed on, then how this group's own
 * proposal did. The podium names the first three places; the text is the first place's only.
 */

const OUTCOME_TITLE = {
	winner: 'needs.results.winner',
	leading: 'needs.results.leading',
	none: 'needs.results.none',
	unranked: 'needs.results.too_few',
} as const;

/** A proposal the whole class looks at: who wrote it, the text, its score. */
function topProposal(proposal: ScoredProposal): m.Vnode {
	return m('li.needs-top', { key: proposal.tableId, 'data-testid': 'result-top' }, [
		m('p.needs-top__group', proposal.group),
		m('p.needs-result__text', { dir: 'auto' }, proposal.text),
		proposal.score === null ? null : scoreNumber(proposal.score),
		ratedLine(proposal),
	]);
}

/** A group on the podium: its name and its score. */
const placed = ({ tableId, group, score }: ScoredProposal): m.Vnode =>
	m('p.needs-podium__name', { key: tableId }, [
		m('strong', group),
		score === null ? null : m('bdi', { dir: 'ltr' }, scoreText(score)),
	]);

function classResult(view: ConsensusView): m.Vnode {
	const { outcome, top } = view;
	const steps = podiumOf(view);
	const attrs = { 'data-testid': 'result-class', 'data-outcome': outcome };
	if (top.length === 0) {
		return m('section.needs-result', attrs, m('h2.needs-result__big', t(OUTCOME_TITLE[outcome])));
	}

	return m('section.needs-result', attrs, [
		m('h2.needs-result__small', t(OUTCOME_TITLE[outcome])),
		// One place alone is the winner's text by itself.
		steps.length > 1 ? podium(steps, placed) : null,
		m('ul.needs-tops', top.map(topProposal)),
	]);
}

/** Our own proposal: the full picture, with how the faces split. */
function ourResult(
	view: ConsensusView,
	{ tableId, nameIndex }: GameGroup,
	mates: m.Children,
): m.Vnode {
	const mine = ownResult(view, tableId);
	const title = m('h2.needs-result__small', t('needs.ours.title', { group: groupName(nameIndex) }));
	if (!mine) {
		return m('section.needs-result', { 'data-testid': 'result-ours' }, [
			title,
			mates,
			m('p.needs-result__line', t('needs.rate.ours_out')),
		]);
	}
	const isTop = view.top.includes(mine);
	const praise = view.outcome === 'winner' ? 'needs.results.won' : 'needs.results.ours_leading';

	return m('section.needs-result', { 'data-testid': 'result-ours' }, [
		title,
		mates,
		isTop ? m('p.needs-result__praise', { 'data-testid': 'result-praise' }, t(praise)) : null,
		scoreBlock(mine),
	]);
}

/** What this phone says of its own group once the board opened its place; '' before. */
function ourPlace({ steps, stateOf, current }: PodiumReveal, group: GameGroup | null): string {
	const ours = steps.find(
		({ place, proposals }) =>
			stateOf(place) === 'risen' && proposals.some(({ tableId }) => tableId === group?.tableId),
	);
	if (!ours) return '';
	const line = t('needs.podium.ours', { n: ours.place });

	return ours === current ? `${line} ${t('needs.podium.your_turn')}` : line;
}

/** While the places open: the class looks up, and a group on the podium knows that it is its turn. */
function opening(reveal: PodiumReveal, ours: string): m.Vnode {
	return m('section.needs-result', { 'data-testid': 'result-opening' }, [
		m('h2.needs-result__big', t('needs.podium.look')),
		podium(reveal.steps, placed, reveal),
		ours ? m('p.needs-result__praise', { 'data-testid': 'result-our-place' }, ours) : null,
	]);
}

/** One line for readers, there from the first closed place to the winner, so each change is heard. */
function spoken(reveal: PodiumReveal, { outcome, top }: ConsensusView, ours: string): m.Vnode {
	const winner = `${t(OUTCOME_TITLE[outcome])}: ${top.map(({ group }) => group).join(', ')}`;
	const text = reveal.done ? winner : `${t('needs.podium.look')} ${ours}`;

	return m('p.visually-hidden', { role: 'status', 'data-testid': 'result-spoken' }, text);
}

function talk(): m.Vnode {
	return m('section.needs-panel', { 'data-testid': 'result-talk' }, [
		m('h2.needs-result__small', t('needs.results.talk_title')),
		m('p.needs-result__line', t('needs.results.talk_agree')),
	]);
}

export function consensusResults(
	game: ClassNeedsGame & { results: NeedsResults },
	consensus: NeedsConsensus,
	group: GameGroup | null,
	/** Who sits in my group; a phone may read no other group's names. */
	mates: m.Children = null,
): m.Vnode {
	const reveal = revealOf(game, serverNow());
	const view = consensusView(game, consensus);
	const ours = ourPlace(reveal, group);
	const status = game.podium && reveal.steps.length > 0 ? spoken(reveal, view, ours) : null;
	if (!reveal.done) return m('.needs-results', [status, opening(reveal, ours)]);

	return m('.needs-results', [
		status,
		classResult(view),
		group ? ourResult(view, group, mates) : null,
		talk(),
	]);
}
