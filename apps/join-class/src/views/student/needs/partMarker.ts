import m from 'mithril';
import { NEEDS_PART } from '@freedi/shared-types';
import '@/styles/needs/round.scss';
import { t } from '@/lib/i18n';

const PART_LABEL = {
	[NEEDS_PART.ask]: 'needs.part.ask',
	[NEEDS_PART.round]: 'needs.part.round',
	[NEEDS_PART.write]: 'needs.part.write',
	[NEEDS_PART.rate]: 'needs.part.rate',
	[NEEDS_PART.improve]: 'needs.part.improve',
	[NEEDS_PART.rateAgain]: 'needs.part.rateAgain',
} as const;

type MarkedPart = keyof typeof PART_LABEL;

const TALK_THEN_WRITE: readonly MarkedPart[] = [NEEDS_PART.round, NEEDS_PART.write];
/** The parts of one round of the investigation questions. */
export const CHOOSE_THEN_TALK: readonly MarkedPart[] = [NEEDS_PART.ask, NEEDS_PART.round];

/** The rating step: the class rates, the groups improve, the class rates again. */
export const RATE_IMPROVE_RATE: readonly MarkedPart[] = [
	NEEDS_PART.rate,
	NEEDS_PART.improve,
	NEEDS_PART.rateAgain,
];

/** Where a step of two parts stands: by default the round, then writing. */
export function partMarker(
	partKey: string | undefined,
	parts: readonly MarkedPart[] = TALK_THEN_WRITE,
): m.Vnode {
	const part = (key: string, label: string): m.Vnode =>
		m('li.needs-parts__part', { 'aria-current': key === partKey ? 'step' : undefined }, t(label));

	return m(
		'ol.needs-parts',
		parts.map((key) => part(key, PART_LABEL[key])),
	);
}
