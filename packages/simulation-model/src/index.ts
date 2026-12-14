/**
 * @freedi/simulation-model
 *
 * Model packs of mechanism cards, as data, and the engine that turns a card
 * into an impact estimate. Pure TypeScript: no Firebase, no React, no clock.
 */

export type {
	BlockTitles,
	CardComputation,
	CardConfidence,
	CardFlags,
	CardFormulas,
	CardParameter,
	ComputableCard,
	DescriptiveCard,
	MechanismCard,
	MechanismCardBase,
	ModelPack,
	OutputExpression,
	PackSummary,
	PackValidation,
	ParameterStatus,
	PayerRow,
	PayerTemplate,
	RangeValues,
	SentenceTemplate,
} from './types';
export { isComputableCard } from './types';

export { getCard, getPack, listPacks } from './registry';
export { computeCard } from './compute';
export { validatePack, collectStrings } from './validate';
export { big, nis, nisNumber, num, pct, FORMATTERS } from './formatters';
export type { Formatter } from './formatters';
export { evaluateExpression, listIdentifiers, parseExpression, ExpressionError } from './expression';
export type { ExpressionNode, Scope } from './expression';
export { conditionHolds, listPlaceholders, renderTemplate, TEXT_PLACEHOLDERS } from './template';
export type { TemplatePlaceholder, TemplateTexts } from './template';
