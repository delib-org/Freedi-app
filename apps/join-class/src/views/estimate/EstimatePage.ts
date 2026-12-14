import m from 'mithril';
import type {
	ImpactEstimate,
	ImpactEstimateBlock,
	ImpactEstimatePayer,
} from '@freedi/shared-types';
import '@/styles/estimate-page.scss';
import '@/styles/night/estimate.scss';
import '@/styles/mulberry/estimate.scss';
import { t } from '@/lib/i18n';
import { kindChip } from '@/components/EstimateLine';
import type { EstimateAudience } from '@/lib/classroom/impactEstimate';
import { lessonPath, modelPath } from '@/lib/classroom/estimateRoutes';
import type { EstimateSurface } from '@/lib/classroom/estimateRoutes';
import { focusHeading, pageBack } from './pageParts';

/**
 * The explanation page behind "למה?" (docs/ia/join-class-impact-estimate.md 9.1),
 * the same component on the student's and the teacher's route. Readable in a
 * minute: the restatement, three short blocks, the main assumption, what is left
 * out. A block with nothing to say is left out. The text is content the server
 * wrote; only the headings without a pack title are fixed strings.
 */

export interface EstimatePageAttrs {
	surface: EstimateSurface;
	mid: string;
	proposalId: string;
	state: 'loading' | 'ready' | 'gone';
	estimate?: ImpactEstimate;
	/** The proposal as written (shown to a classmate and to the teacher, not to its author). */
	proposalText?: string;
	audience?: EstimateAudience;
}

type FallbackTitle = 'personal' | 'collective' | 'who_pays';

/** A block title is content from the pack; an empty one means "use the fixed fallback". */
function titleOf(title: string | undefined, fallback: FallbackTitle): string {
	return title?.trim() || t(`estimate.page.block.${fallback}`);
}

/** A sentence that closes itself: several of them read as one paragraph. */
const CLOSED_SENTENCE = /[.!?…:]$/;

/**
 * A block's sentences. Full sentences run on as one paragraph; a pack's short
 * points come without a full stop, so they are a list, one point per line
 * (joined, they would read as one endless sentence).
 */
function paragraphs(sentences: readonly string[] | undefined): m.Children {
	const shown = (sentences ?? []).map((sentence) => sentence.trim()).filter(Boolean);
	if (shown.length === 0) return null;
	if (shown.length === 1 || shown.every((sentence) => CLOSED_SENTENCE.test(sentence))) {
		return m('p.estimate-card__text', { dir: 'auto' }, shown.join(' '));
	}

	return m(
		'ul.model-list',
		shown.map((sentence) => m('li.model-list__item', { dir: 'auto' }, sentence)),
	);
}

function hasContent(block: ImpactEstimateBlock | undefined): block is ImpactEstimateBlock {
	return Boolean(block && (block.headline?.trim() || block.sentences.some((s) => s.trim())));
}

function effectBlock(
	block: ImpactEstimateBlock | undefined,
	fallback: FallbackTitle,
	extra?: string,
): m.Children {
	const more = extra?.trim();
	if (!hasContent(block) && !more) return null;

	return m('section.estimate-card', [
		m('h2.estimate-card__title', titleOf(block?.title, fallback)),
		block?.headline?.trim()
			? m('p.estimate-card__figure', { dir: 'auto' }, block.headline.trim())
			: null,
		paragraphs(block?.sentences),
		more ? m('p.estimate-card__text', { dir: 'auto' }, more) : null,
	]);
}

function payerRow(row: ImpactEstimatePayer): m.Vnode {
	return m('p.estimate-card__text', { dir: 'auto' }, [
		m('strong.estimate-card__who', `${row.who}:`),
		` ${row.text}`,
	]);
}

function whoPaysBlock(whoPays: ImpactEstimate['whoPays']): m.Children {
	const rows = (whoPays?.rows ?? []).filter((row) => row.who.trim() && row.text.trim());
	if (rows.length === 0) return null;

	return m('section.estimate-card.estimate-card--pays', [
		m('h2.estimate-card__title', titleOf(whoPays?.title, 'who_pays')),
		rows.map(payerRow),
	]);
}

function titledText(titleKey: string, body: m.Children): m.Children {
	return body ? m('.estimate-card__part', [m('h2.estimate-card__title', t(titleKey)), body]) : null;
}

/** The main assumption and what is left out share one card, each under its own heading. */
function limitsBlock(estimate: ImpactEstimate): m.Children {
	const assumption = estimate.mainAssumption?.trim();
	const parts = [
		titledText(
			'estimate.page.assumption',
			assumption ? m('p.estimate-card__text', { dir: 'auto' }, assumption) : null,
		),
		titledText('estimate.page.gaps', paragraphs(estimate.gaps)),
	].filter(Boolean);

	return parts.length > 0 ? m('section.estimate-card', parts) : null;
}

function proposalBlock(attrs: EstimatePageAttrs): m.Children {
	const text = attrs.proposalText?.trim();
	if (attrs.audience === 'author' || !text) return null;

	return m('section.estimate-card', [
		m('p.estimate-card__eyebrow', t('proposal.title')),
		m('p.estimate-card__lead', { dir: 'auto' }, text),
	]);
}

function restatementBlock(attrs: EstimatePageAttrs, estimate: ImpactEstimate): m.Children {
	const restatement = estimate.restatement?.trim();
	if (!restatement) return null;
	const leadIn =
		attrs.audience === 'author' ? 'estimate.page.understood_mine' : 'estimate.page.understood';

	return m('section.estimate-card', [
		m('p.estimate-card__eyebrow', t(leadIn)),
		m('p.estimate-card__lead', { dir: 'auto' }, restatement),
	]);
}

function modelLink(attrs: EstimatePageAttrs, estimate: ImpactEstimate): m.Children {
	if (estimate.kind !== 'model' || !estimate.packId || !estimate.cardId) return null;

	return m(
		m.route.Link,
		{
			class: 'estimate-page__link',
			href: modelPath(attrs.surface, attrs.mid, estimate.packId, estimate.cardId, attrs.proposalId),
			'data-testid': 'estimate-to-model',
		},
		t('estimate.page.to_model'),
	);
}

function readyBody(attrs: EstimatePageAttrs, estimate: ImpactEstimate): m.Children {
	const isModel = estimate.kind === 'model';
	const reasoning = estimate.reasoning?.trim();

	return [
		m('header.estimate-page__head', [
			m('h1.estimate-page__title', { tabindex: -1, oncreate: focusHeading }, t('estimate.label')),
			kindChip(estimate.kind),
		]),
		m(
			'p.estimate-page__intro',
			t(isModel ? 'estimate.page.intro_model' : 'estimate.page.intro_hypothesis'),
		),
		proposalBlock(attrs),
		restatementBlock(attrs, estimate),
		effectBlock(estimate.personal, 'personal'),
		// Without a disagreement the reasoning closes the wide effect; with one it has its own block.
		effectBlock(estimate.collective, 'collective', estimate.disputed ? undefined : reasoning),
		whoPaysBlock(estimate.whoPays),
		estimate.disputed
			? m('section.estimate-card.estimate-card--disputed', [
					m('h2.estimate-card__title', t('estimate.page.disputed')),
					reasoning ? m('p.estimate-card__text', { dir: 'auto' }, reasoning) : null,
				])
			: null,
		limitsBlock(estimate),
		modelLink(attrs, estimate),
	];
}

function goneBody(): m.Children {
	return [
		m('header.estimate-page__head', [
			m('h1.estimate-page__title', { tabindex: -1, oncreate: focusHeading }, t('estimate.label')),
		]),
		m('p.estimate-page__gone', { 'data-testid': 'estimate-gone' }, t('estimate.page.gone')),
	];
}

function loadingBody(): m.Children {
	return m(
		'.estimate-page__skeleton',
		{ 'aria-busy': 'true', 'aria-label': t('estimate.page.loading') },
		[m('.estimate-page__skeleton-card'), m('.estimate-page__skeleton-card')],
	);
}

export const EstimatePage: m.Component<EstimatePageAttrs> = {
	view({ attrs }) {
		const { estimate } = attrs;
		const ready = attrs.state === 'ready' && estimate !== undefined;

		const root = {
			class: attrs.surface === 't' ? 'estimate-page--teacher' : '',
			'data-testid': 'estimate-page',
			'data-state': attrs.state,
		};

		return m('main.estimate-page', root, [
			// The back control is first on the page. The teacher's back bar is drawn by her route.
			attrs.surface === 'm' ? pageBack(lessonPath(attrs.mid), t('estimate.back_lesson')) : null,
			attrs.state === 'loading' ? loadingBody() : null,
			ready ? readyBody(attrs, estimate) : null,
			attrs.state === 'gone' || (attrs.state === 'ready' && !estimate) ? goneBody() : null,
		]);
	},
};
