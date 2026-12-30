import m from 'mithril';
import '@/styles/needs/podium.scss';
import { t } from '@/lib/i18n';
import type { PodiumStep, ScoredProposal } from '@/lib/needs/consensusView';

/**
 * The first three places as an Olympic podium: the first in the middle and highest, the second
 * and the third beside it. A reader hears them in order; only the eye sees them side by side.
 */
export function podium(
	steps: readonly PodiumStep[],
	card: (proposal: ScoredProposal, place: number) => m.Vnode,
): m.Children {
	if (steps.length === 0) return null;

	return m(
		'ol.needs-podium',
		{ role: 'list', 'data-testid': 'podium' },
		steps.map(({ place, proposals }) =>
			m(
				'li.needs-podium__step',
				{ key: place, 'data-testid': 'podium-step', 'data-place': String(place) },
				[
					m(
						'.needs-podium__cards',
						proposals.map((proposal) => card(proposal, place)),
					),
					m('.needs-podium__block', [
						m('span.needs-podium__number', { 'aria-hidden': 'true' }, String(place)),
						m('span.visually-hidden', t('needs.results.place_n', { n: place })),
					]),
				],
			),
		),
	);
}
