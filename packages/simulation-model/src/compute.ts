import { evaluateExpression, Scope } from './expression';
import { nis, nisNumber } from './formatters';
import { conditionHolds, renderTemplate, TemplateTexts } from './template';
import { CardComputation, CardParameter, ComputableCard, MechanismCard, ModelPack, isComputableCard } from './types';

type ParameterSet = 'value' | 'low' | 'high';

const PARAMETER_PREFIX = 'p.';
const RANGE_JOINER = ' עד ';
const LATE_RANGE = `${nis(0)} היום`;

interface Evaluation {
	scope: Scope;
	outputs: Record<string, number>;
}

/**
 * Names an expression can read: pack constants, then parameters, then
 * outputs (each later layer hides an earlier one with the same name).
 * `p.name` always reaches the parameter.
 */
function evaluateOutputs(pack: ModelPack, card: ComputableCard, which: ParameterSet): Evaluation {
	const scope: Record<string, number> = { ...pack.constants };
	const entries: [string, CardParameter][] = Object.entries(card.parameters);
	for (const [name, parameter] of entries) {
		scope[name] = parameter[which];
		scope[PARAMETER_PREFIX + name] = parameter[which];
	}
	const outputs: Record<string, number> = {};
	for (const output of card.outputs) {
		const value = evaluateExpression(output.expr, scope);
		outputs[output.name] = value;
		scope[output.name] = value;
	}

	return { scope, outputs };
}

function readPersonal(card: ComputableCard, outputs: Record<string, number>): number {
	const value = outputs[card.personalOutput];
	if (value === undefined) {
		throw new Error(`Card "${card.id}" has no output named "${card.personalOutput}"`);
	}

	return value;
}

/** The prototype's range logic, word for word. */
function buildRangeText(card: ComputableCard, value: number, low: number, high: number): string {
	if (card.flags.late) return LATE_RANGE;
	if (Math.round(low) === Math.round(high)) return nis(value);

	return nis(Math.max(0, low)) + RANGE_JOINER + nis(high);
}

function buildRangeShort(card: ComputableCard, value: number, low: number, high: number): string {
	if (card.flags.late) return LATE_RANGE;
	if (Math.round(low) === Math.round(high)) return nis(value);

	return nisNumber(Math.max(0, low)) + RANGE_JOINER + nis(high);
}

/**
 * Compute one card with the pack's constants: default, low and high
 * parameter values. Returns null for a card without formulas.
 * Deterministic: no dates, no randomness.
 */
export function computeCard(pack: ModelPack, card: MechanismCard): CardComputation | null {
	if (!isComputableCard(card)) return null;

	const base = evaluateOutputs(pack, card, 'value');
	const low = evaluateOutputs(pack, card, 'low');
	const high = evaluateOutputs(pack, card, 'high');
	const personal = {
		value: readPersonal(card, base.outputs),
		low: readPersonal(card, low.outputs),
		high: readPersonal(card, high.outputs),
	};
	const rangeText = buildRangeText(card, personal.value, personal.low, personal.high);
	const rangeShort = buildRangeShort(card, personal.value, personal.low, personal.high);
	const texts: TemplateTexts = {
		range: rangeText,
		rangeShort,
		low: nis(Math.max(0, personal.low)),
		high: nis(personal.high),
	};
	const render = (template: string): string => renderTemplate(template, base.scope, texts);

	return {
		packId: pack.id,
		packVersion: pack.version,
		cardId: card.id,
		personal,
		rangeText,
		rangeShort,
		collectiveTitle: card.flags.law ? pack.blockTitles.collectiveLaw : pack.blockTitles.collective,
		collectiveSentences: card.collective
			.filter((sentence) => conditionHolds(sentence.when, base.scope))
			.map((sentence) => render(sentence.text)),
		whoPays: card.whoPays
			.filter((row) => conditionHolds(row.when, base.scope))
			.map((row) => ({ who: render(row.who), text: render(row.text) })),
		linePersonal: render(card.linePersonal),
		lineCollective: render(card.lineCollective),
		mainAssumption: render(card.mainAssumption),
		outputs: base.outputs,
		outputsLow: low.outputs,
		outputsHigh: high.outputs,
	};
}
