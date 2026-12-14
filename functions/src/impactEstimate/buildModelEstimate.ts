import { computeCard } from '@freedi/simulation-model';
import type { ComputableCard, ModelPack } from '@freedi/simulation-model';
import { withoutAssumptionLabel } from './sanitize';
import type { ReadyEstimateFields } from './types';

/**
 * Step B: a model estimate. Every number and every sentence comes from the
 * mechanism card and `computeCard`, so the same card gives the same estimate to
 * everyone. The only text a language model wrote is `restatement`.
 */

const PER_MONTH = 'בחודש';
const ON_PAPER = 'על הנייר';
const DISPUTED_CONFIDENCE = 'במחלוקת';
const MAX_GAPS = 3;

/** "100 עד 705 ₪ בחודש"; a late card reads "0 ₪ היום"; a paper card says so. */
function personalHeadline(card: ComputableCard, rangeShort: string): string {
	if (card.flags.late) return rangeShort;
	const monthly = `${rangeShort} ${PER_MONTH}`;

	return card.flags.paper ? `${monthly}, ${ON_PAPER}` : monthly;
}

export function isDisputedCard(card: ComputableCard): boolean {
	return (
		card.confidence.collective === DISPUTED_CONFIDENCE ||
		Object.values(card.parameters).some((parameter) => parameter.status === 'disputed')
	);
}

export function buildModelEstimate(
	pack: ModelPack,
	card: ComputableCard,
	restatement: string,
): ReadyEstimateFields {
	const computed = computeCard(pack, card);
	if (!computed) throw new Error(`Card "${card.id}" of pack "${pack.id}" cannot be computed`);

	return {
		kind: 'model',
		packId: pack.id,
		modelVersion: computed.packVersion,
		cardId: card.id,
		restatement,
		linePersonal: computed.linePersonal,
		lineCollective: computed.lineCollective,
		personal: {
			title: pack.blockTitles.personal,
			headline: personalHeadline(card, computed.rangeShort),
			sentences: [card.plain],
		},
		collective: { title: computed.collectiveTitle, sentences: computed.collectiveSentences },
		whoPays: { title: pack.blockTitles.whoPays, rows: computed.whoPays },
		mainAssumption: withoutAssumptionLabel(computed.mainAssumption),
		gaps: card.gaps.slice(0, MAX_GAPS),
		disputed: isDisputedCard(card),
	};
}
