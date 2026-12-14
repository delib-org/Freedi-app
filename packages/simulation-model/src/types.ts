/**
 * Simulation model types.
 *
 * A "model pack" is one topic (cost of living is the first). A pack holds
 * "mechanism cards". A card is data only: parameters, named outputs written
 * as small expressions, and sentence templates. The engine knows nothing
 * about the topic.
 */

export type ParameterStatus = 'sourced' | 'partial' | 'assumption' | 'disputed';

export interface CardParameter {
	value: number;
	low: number;
	high: number;
	unit: string;
	description: string;
	source: string;
	status: ParameterStatus;
}

/** One named output. `expr` may use parameters, pack constants and earlier outputs. */
export interface OutputExpression {
	name: string;
	expr: string;
}

/** The formulas as text for people to read on the model page (not computed). */
export interface CardFormulas {
	personal: string;
	collective: string;
	whoPays: string;
}

/** A sentence with placeholders. Shown only when `when` is absent or true. */
export interface SentenceTemplate {
	text: string;
	when?: string;
}

/** One "who pays" row: who, and what it costs them. */
export interface PayerTemplate {
	who: string;
	text: string;
	when?: string;
}

export interface CardFlags {
	/** Only the state can do it (the collective block reads "if the state does it"). */
	law: boolean;
	/** The personal saving is "on paper" only. */
	paper: boolean;
	/** Nothing changes today; the effect arrives years later. */
	late: boolean;
}

export interface CardConfidence {
	personal: string;
	collective: string;
}

/** Fields every card has, with or without formulas. */
export interface MechanismCardBase {
	id: string;
	name: string;
	claim: string;
	flags: CardFlags;
	gaps: string[];
	tests: string[];
}

/** A card the engine can compute. */
export interface ComputableCard extends MechanismCardBase {
	plain: string;
	confidence: CardConfidence;
	parameters: Record<string, CardParameter>;
	formulas: CardFormulas;
	outputs: OutputExpression[];
	/** Name of the output that is the monthly personal saving. */
	personalOutput: string;
	collective: SentenceTemplate[];
	whoPays: PayerTemplate[];
	linePersonal: string;
	lineCollective: string;
	mainAssumption: string;
}

/** A card with a claim and gaps but no formulas yet. */
export interface DescriptiveCard extends MechanismCardBase {
	noModelText: string;
}

export type MechanismCard = ComputableCard | DescriptiveCard;

export interface BlockTitles {
	personal: string;
	collective: string;
	collectiveLaw: string;
	whoPays: string;
}

export interface ModelPack {
	id: string;
	name: string;
	version: string;
	constants: Record<string, number>;
	constantDescriptions: Record<string, string>;
	blockTitles: BlockTitles;
	cards: MechanismCard[];
}

export interface PackSummary {
	id: string;
	name: string;
	version: string;
	cardIds: string[];
}

export interface RangeValues {
	value: number;
	low: number;
	high: number;
}

export interface PayerRow {
	who: string;
	text: string;
}

/** What `computeCard` returns. Same pack + same card = same result, always. */
export interface CardComputation {
	packId: string;
	packVersion: string;
	cardId: string;
	/** Monthly personal saving in ILS, unrounded. */
	personal: RangeValues;
	/** The prototype's range text, e.g. "100 ₪ עד 705 ₪" or "0 ₪ היום". */
	rangeText: string;
	/** The same range with one currency sign, e.g. "100 עד 705 ₪". */
	rangeShort: string;
	collectiveTitle: string;
	collectiveSentences: string[];
	whoPays: PayerRow[];
	linePersonal: string;
	lineCollective: string;
	mainAssumption: string;
	/** Raw outputs at default, low and high parameter values. */
	outputs: Record<string, number>;
	outputsLow: Record<string, number>;
	outputsHigh: Record<string, number>;
}

export interface PackValidation {
	valid: boolean;
	errors: string[];
}

export function isComputableCard(card: MechanismCard): card is ComputableCard {
	return 'outputs' in card && Array.isArray(card.outputs);
}
