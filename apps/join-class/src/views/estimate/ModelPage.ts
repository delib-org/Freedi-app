import m from 'mithril';
import { getCard, getPack, isComputableCard, num } from '@freedi/simulation-model';
import type {
	CardFlags,
	CardParameter,
	ComputableCard,
	MechanismCard,
	ModelPack,
} from '@freedi/simulation-model';
import '@/styles/estimate-page.scss';
import '@/styles/night/estimate.scss';
import '@/styles/mulberry/estimate.scss';
import { t } from '@/lib/i18n';
import { estimatePath, lessonPath } from '@/lib/classroom/estimateRoutes';
import type { EstimateSurface } from '@/lib/classroom/estimateRoutes';
import { focusHeading, pageBack } from './pageParts';

/**
 * The model page (docs/ia/join-class-impact-estimate.md 9.2): one mechanism card
 * of a model pack, read-only, reached only from the explanation page. The card
 * is data bundled with the app (@freedi/simulation-model); sources are plain
 * text, never links. Each parameter is a labelled record, so it reads on a
 * 360px phone without a table to scroll sideways.
 */

export interface ModelPageAttrs {
	surface: EstimateSurface;
	mid: string;
	packId: string;
	cardId: string;
	/** The proposal whose explanation led here: "back" returns to it. */
	from?: string;
}

const FLAGS: readonly (keyof CardFlags)[] = ['law', 'paper', 'late'];

function section(titleKey: string, body: m.Children, testId?: string): m.Vnode {
	return m('section.estimate-card', { 'data-testid': testId }, [
		m('h2.estimate-card__title', t(titleKey)),
		body,
	]);
}

function claimSection(card: MechanismCard): m.Vnode {
	const plain = isComputableCard(card) ? card.plain : '';
	const flags = FLAGS.filter((flag) => card.flags[flag]);

	return section('estimate.model.claim', [
		m('p.estimate-card__lead', { dir: 'auto' }, card.claim),
		plain
			? m('p.estimate-card__text', { dir: 'auto' }, [
					m('strong.estimate-card__who', `${t('estimate.model.plain')}:`),
					` ${plain}`,
				])
			: null,
		isComputableCard(card) ? null : m('p.estimate-card__text', { dir: 'auto' }, card.noModelText),
		flags.map((flag) => m('p.estimate-card__text', t(`estimate.model.flag.${flag}`))),
	]);
}

/** The formulas as text for people to read, each under the pack's own block title. */
function formulasSection(pack: ModelPack, card: ComputableCard): m.Vnode {
	const titles = pack.blockTitles;
	const blocks: readonly [string, string][] = [
		[titles.personal, card.formulas.personal],
		[card.flags.law ? titles.collectiveLaw : titles.collective, card.formulas.collective],
		[titles.whoPays, card.formulas.whoPays],
	];

	return section(
		'estimate.model.formulas',
		blocks
			.filter(([, formula]) => formula.trim() !== '')
			.map(([title, formula]) =>
				m('.estimate-card__part', [
					m('h3.estimate-card__subtitle', title),
					// Formulas are written left to right whatever the page's direction.
					m('pre.model-formula', { dir: 'ltr' }, formula),
				]),
			),
	);
}

function field(label: string, value: m.Children): m.Children {
	return [m('dt.model-param__label', label), m('dd.model-param__value', value)];
}

function parameterRecord(name: string, parameter: CardParameter): m.Vnode {
	const hasRange = parameter.low !== parameter.high;

	return m('li.model-param', { 'data-testid': 'model-param' }, [
		m('p.model-param__name', [
			m('span', { dir: 'auto' }, parameter.description),
			m('code.model-param__symbol', { dir: 'ltr' }, name),
		]),
		m('dl.model-param__fields', [
			field(t('estimate.model.param.value'), [
				m('span.model-param__number', { dir: 'ltr' }, num(parameter.value)),
				` ${parameter.unit}`,
			]),
			field(t('estimate.model.param.source'), m('span', { dir: 'auto' }, parameter.source)),
		]),
		hasRange
			? m(
					'p.model-param__range',
					t('estimate.model.param.range', {
						low: num(parameter.low),
						high: num(parameter.high),
					}),
				)
			: null,
		m(
			'p.model-param__status',
			{ class: `model-param__status--${parameter.status}` },
			t(`estimate.model.status.${parameter.status}`),
		),
	]);
}

/** A pack constant, in the same record shape as a card's parameter. */
function constantRecord(pack: ModelPack, name: string): m.Vnode {
	return m('li.model-param', { 'data-testid': 'model-constant' }, [
		m('p.model-param__name', [
			m('span', { dir: 'auto' }, pack.constantDescriptions[name] ?? name),
			m('code.model-param__symbol', { dir: 'ltr' }, name),
		]),
		m(
			'dl.model-param__fields',
			field(
				t('estimate.model.param.value'),
				m('span.model-param__number', { dir: 'ltr' }, num(pack.constants[name])),
			),
		),
	]);
}

function parametersSection(pack: ModelPack, card: ComputableCard): m.Vnode {
	return section(
		'estimate.model.parameters',
		m('ul.model-params', [
			Object.entries(card.parameters).map(([name, parameter]) => parameterRecord(name, parameter)),
			Object.keys(pack.constants).map((name) => constantRecord(pack, name)),
		]),
		'model-parameters',
	);
}

function confidenceSection(pack: ModelPack, card: ComputableCard): m.Vnode {
	const titles = pack.blockTitles;
	const collectiveTitle = card.flags.law ? titles.collectiveLaw : titles.collective;

	return section(
		'estimate.model.confidence',
		m('dl.model-param__fields', [
			field(titles.personal, card.confidence.personal),
			field(collectiveTitle, card.confidence.collective),
		]),
	);
}

function listSection(titleKey: string, items: readonly string[]): m.Children {
	const shown = items.map((item) => item.trim()).filter(Boolean);
	if (shown.length === 0) return null;

	return section(
		titleKey,
		m(
			'ul.model-list',
			shown.map((item) => m('li.model-list__item', { dir: 'auto' }, item)),
		),
	);
}

function cardBody(pack: ModelPack, card: MechanismCard): m.Children {
	const computable = isComputableCard(card) ? card : null;

	return [
		m('header.estimate-page__head.estimate-page__head--stacked', [
			m(
				'h1.estimate-page__title',
				{ tabindex: -1, dir: 'auto', oncreate: focusHeading },
				card.name,
			),
			m(
				'p.estimate-page__intro',
				t('estimate.model.pack_line', { pack: pack.name, version: pack.version }),
			),
		]),
		claimSection(card),
		computable ? formulasSection(pack, computable) : null,
		computable ? parametersSection(pack, computable) : null,
		computable ? confidenceSection(pack, computable) : null,
		listSection('estimate.model.gaps', card.gaps),
		listSection('estimate.model.tests', card.tests),
	];
}

function goneBody(): m.Children {
	return [
		m('header.estimate-page__head', [
			m(
				'h1.estimate-page__title',
				{ tabindex: -1, oncreate: focusHeading },
				t('estimate.model.title'),
			),
		]),
		m('p.estimate-page__gone', { 'data-testid': 'model-gone' }, t('estimate.model.gone')),
	];
}

/** The student's back control: to the explanation that led here, else to the lesson. */
function studentBack(attrs: ModelPageAttrs): m.Children {
	return attrs.from
		? pageBack(estimatePath('m', attrs.mid, attrs.from), t('estimate.model.back'))
		: pageBack(lessonPath(attrs.mid), t('estimate.back_lesson'));
}

export const ModelPage: m.Component<ModelPageAttrs> = {
	view({ attrs }) {
		const pack = getPack(attrs.packId);
		const card = getCard(attrs.packId, attrs.cardId);

		return m(
			'main.estimate-page.estimate-page--model',
			{
				class: attrs.surface === 't' ? 'estimate-page--teacher' : '',
				'data-testid': 'model-page',
				'data-state': pack && card ? 'ready' : 'gone',
			},
			[
				attrs.surface === 'm' ? studentBack(attrs) : null,
				pack && card ? cardBody(pack, card) : goneBody(),
			],
		);
	},
};
