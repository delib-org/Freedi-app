import m from 'mithril';
import type { ImpactEstimateKind } from '@freedi/shared-types';
import '@/styles/estimate-line.scss';
import { t } from '@/lib/i18n';
import type { EstimateView } from '@/lib/classroom/impactEstimate';
import { ESTIMATE_LINK_ATTRIBUTE, rememberEstimateLink } from '@/lib/classroom/estimateReturn';

/**
 * The estimate line (docs/ia/join-class-impact-estimate.md 5): "הערכה" and its
 * kind, up to two sentences, and "למה?" at the end of the text. One component for
 * the student's cards and the teacher's console; each surface gives it its look.
 * It draws what the rule decided (lib/classroom/impactEstimate.ts): the line, the
 * teacher's failed note, or nothing at all.
 */

export interface EstimateLineAttrs {
	view: EstimateView;
	/** The explanation page on the caller's surface (`/m/...` or `/t/...`). */
	href: string;
	proposalId: string;
	/** Id of the element holding the proposal's text: it describes the link in a list of cards. */
	describedBy?: string;
	/** Not inside a card (under the write box): the line brings its own surface. */
	standalone?: boolean;
}

const DEFAULT_KIND: ImpactEstimateKind = 'hypothesis';

/** The words of a kind: always text, never colour alone. */
export function kindLabel(kind: ImpactEstimateKind | undefined): string {
	return t(`estimate.kind.${kind ?? DEFAULT_KIND}`);
}

/** The kind chip, shared with the explanation page's title. */
export function kindChip(kind: ImpactEstimateKind | undefined): m.Vnode {
	const shown = kind ?? DEFAULT_KIND;

	return m('span.estimate-kind', { class: `estimate-kind--${shown}` }, kindLabel(shown));
}

function sentencesOf(personal: string | undefined, collective: string | undefined): string {
	return [personal, collective]
		.map((sentence) => sentence?.trim() ?? '')
		.filter(Boolean)
		.join(' ');
}

export const EstimateLine: m.Component<EstimateLineAttrs> = {
	view({ attrs }) {
		const { view, proposalId } = attrs;
		if (view.kind === 'none') return null;
		if (view.kind === 'failed') {
			return m(
				'p.estimate-line.estimate-line--failed',
				{ 'data-testid': 'estimate-failed' },
				t('console.estimate.failed'),
			);
		}
		const { estimate } = view;

		return m(
			'.estimate-line',
			{
				class: attrs.standalone ? 'estimate-line--standalone' : '',
				role: 'group',
				'aria-label': `${t('estimate.label')}, ${kindLabel(estimate.kind)}`,
				'data-testid': 'estimate-line',
			},
			[
				m('p.estimate-line__head', [
					m('span.estimate-line__label', t('estimate.label')),
					kindChip(estimate.kind),
				]),
				m('p.estimate-line__text', [
					m(
						'span.estimate-line__sentences',
						{ dir: 'auto' },
						sentencesOf(estimate.linePersonal, estimate.lineCollective),
					),
					' ',
					m(
						m.route.Link,
						{
							class: 'estimate-line__why',
							href: attrs.href,
							'aria-label': t('estimate.why_aria'),
							'aria-describedby': attrs.describedBy,
							'data-testid': 'estimate-why',
							[ESTIMATE_LINK_ATTRIBUTE]: proposalId,
							onclick: () => rememberEstimateLink(proposalId),
						},
						t('estimate.why'),
					),
				]),
			],
		);
	},
};

/**
 * The line as a card's `note`, or undefined when there is nothing to draw: a
 * caller never mounts an empty wrapper, so a screen without an estimate is
 * exactly the screen of today.
 */
export function estimateNote(attrs: EstimateLineAttrs): m.Children | undefined {
	return attrs.view.kind === 'none' ? undefined : m(EstimateLine, attrs);
}
