import m from 'mithril';
import '@/styles/needs/podium.scss';
import '@/styles/needs/podium-reveal.scss';
import { t } from '@/lib/i18n';
import type { PodiumStep, ScoredProposal } from '@/lib/needs/consensusView';
import type { PodiumReveal, StepState } from '@/lib/needs/podiumReveal';

type Card = (proposal: ScoredProposal, place: number) => m.Vnode;

/** A closed place says nothing about who is on it; under the drums it asks. */
function stepCards({ place, proposals }: PodiumStep, state: StepState, card: Card): m.Children {
	if (state === 'waiting') return null;
	if (state === 'rolling') return m('.needs-podium__who', { 'aria-hidden': 'true' }, '?');

	return m(
		'.needs-podium__cards',
		proposals.map((proposal) => card(proposal, place)),
	);
}

function podiumStep(step: PodiumStep, card: Card, reveal?: PodiumReveal): m.Vnode {
	const { place } = step;
	const state = reveal?.stateOf(place) ?? 'risen';

	return m(
		'li.needs-podium__step',
		{
			key: place,
			'data-testid': 'podium-step',
			'data-place': String(place),
			'data-state': state,
			'data-now': reveal?.current?.place === place ? '' : undefined,
		},
		[
			// Keyed: the cards are new when the place opens, so they rise once.
			m('.needs-podium__top', { key: state }, stepCards(step, state, card)),
			m('.needs-podium__block', { key: 'block' }, [
				m('span.needs-podium__number', { 'aria-hidden': 'true' }, String(place)),
				m('span.visually-hidden', t('needs.results.place_n', { n: place })),
			]),
		],
	);
}

/**
 * The first three places as an Olympic podium: the first in the middle and highest, the second
 * and the third beside it. A reader hears them in order; only the eye sees them side by side.
 * With `reveal` the places open one by one.
 */
export function podium(
	steps: readonly PodiumStep[],
	card: Card,
	reveal?: PodiumReveal,
): m.Children {
	if (steps.length === 0) return null;

	return m(
		'ol.needs-podium',
		{ role: 'list', 'data-testid': 'podium', class: reveal ? 'needs-podium--reveal' : '' },
		steps.map((step) => podiumStep(step, card, reveal)),
	);
}
