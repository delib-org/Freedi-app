import m from 'mithril';
import '@/styles/teacher-plan-parts.scss';
import { t } from '@/lib/i18n';

/**
 * The four numbered parts of the plan screen (docs/ia/join-class-lesson-settings.md 4):
 * the part frame with its number, title and badge, the closed "more options" group
 * with a summary line, and the index at the top of the page.
 */

export const PART_IDS = ['question', 'sides', 'talk', 'look'] as const;
export type PartId = (typeof PART_IDS)[number];
export type PartBadge = 'missing' | 'optional';

export const partDomId = (id: PartId): string => `plan-part-${id}`;
export const partTitleId = (id: PartId): string => `plan-part-${id}-title`;

// ---- which "more options" groups are open ---------------------------------------------

const openGroups = new Set<string>();

export function isMoreOpen(id: string): boolean {
	return openGroups.has(id);
}

export function setMoreOpen(id: string, open: boolean): void {
	if (open) openGroups.add(id);
	else openGroups.delete(id);
}

/** Every group starts closed on each visit to the screen. */
export function resetPlanParts(): void {
	openGroups.clear();
}

// ---- the closed group -------------------------------------------------------------

export interface MoreOptionsAttrs {
	/** Unique on the screen; names the group in `aria-controls`. */
	id: string;
	/** The current values, shown beside the button while the group is closed. */
	summary: string;
}

/** "More options": a real button (aria-expanded) over a panel, with the summary beside it. */
export const MoreOptions: m.Component<MoreOptionsAttrs> = {
	view({ attrs, children }) {
		const open = isMoreOpen(attrs.id);
		const panelId = `plan-more-${attrs.id}`;

		return m('.plan-more', { class: open ? 'plan-more--open' : '' }, [
			m(
				'button.plan-more__toggle',
				{
					type: 'button',
					'aria-expanded': open ? 'true' : 'false',
					'aria-controls': panelId,
					'data-testid': `plan-more-${attrs.id}`,
					onclick: () => setMoreOpen(attrs.id, !open),
				},
				[
					m('span.plan-more__chevron', { 'aria-hidden': 'true' }),
					m('span.plan-more__label', t('plan.more')),
					attrs.summary !== '' ? m('span.plan-more__summary', attrs.summary) : null,
				],
			),
			m('.plan-more__panel', { id: panelId, hidden: !open }, children),
		]);
	},
};

// ---- the part frame ---------------------------------------------------------------

function badgeOf(badge: PartBadge | null): m.Children {
	if (!badge) return null;

	return m(`span.plan-part__badge.plan-part__badge--${badge}`, t(`plan.part.${badge}`));
}

/** One numbered part: a section named by its heading (h2), its badge, then its content. */
export function renderPart(id: PartId, badge: PartBadge | null, content: m.Children): m.Vnode {
	return m(
		`section.plan-part.plan-part--${id}`,
		{ id: partDomId(id), 'aria-labelledby': partTitleId(id) },
		[
			m('header.plan-part__head', [
				m('h2.plan-part__title.plan__section-title', { id: partTitleId(id) }, t(`plan.part.${id}`)),
				badgeOf(badge),
			]),
			content,
		],
	);
}

// ---- the index ----------------------------------------------------------------------

/** Move to a part: open its group when it is the closed look part, scroll, focus its heading. */
export function goToPart(id: PartId): void {
	if (id === 'look') setMoreOpen('look', true);
	m.redraw.sync();
	const section = document.getElementById(partDomId(id));
	if (!section) return;
	const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
	section.scrollIntoView({ block: 'start', behavior: reduce ? 'auto' : 'smooth' });
	const heading = document.getElementById(partTitleId(id));
	if (heading) {
		heading.tabIndex = -1;
		heading.focus({ preventScroll: true });
	}
}

/** The four parts as short links; "missing" shows on the question while it has no text. */
export function renderIndex(questionMissing: boolean): m.Vnode {
	return m(
		'nav.plan-index',
		{ 'aria-label': t('plan.index.aria') },
		m(
			'ol.plan-index__list',
			PART_IDS.map((id) =>
				m('li.plan-index__item', { key: id }, [
					m(
						'button.plan-index__link',
						{ type: 'button', 'data-part': id, onclick: () => goToPart(id) },
						[
							t(`plan.index.${id}`),
							id === 'question' && questionMissing
								? m('span.plan-index__missing', t('plan.part.missing'))
								: null,
						],
					),
				]),
			),
		),
	);
}
