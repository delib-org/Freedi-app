import { evaluateExpression, listIdentifiers, Scope } from './expression';
import { FORMATTERS } from './formatters';

/**
 * Sentence templates. A placeholder is either
 *   {format:expression}  e.g. {nis:C}, {pct:m}, {big:dT*12}
 * or a ready-made text  e.g. {range}, {rangeShort}, {high}
 */

const PLACEHOLDER = /\{([^{}]*)\}/g;

/** Ready-made texts a card may use in its one-line sentences. */
export const TEXT_PLACEHOLDERS: readonly string[] = ['range', 'rangeShort', 'low', 'high'];

export type TemplateTexts = Readonly<Record<string, string>>;

export interface TemplatePlaceholder {
	raw: string;
	format?: string;
	expression?: string;
	textName?: string;
}

export function listPlaceholders(template: string): TemplatePlaceholder[] {
	const found: TemplatePlaceholder[] = [];
	for (const match of template.matchAll(PLACEHOLDER)) {
		const raw = match[1].trim();
		const colon = raw.indexOf(':');
		if (colon < 0) found.push({ raw, textName: raw });
		else found.push({ raw, format: raw.slice(0, colon).trim(), expression: raw.slice(colon + 1).trim() });
	}

	return found;
}

function renderPlaceholder(raw: string, scope: Scope, texts: TemplateTexts): string {
	const colon = raw.indexOf(':');
	if (colon < 0) {
		if (!Object.prototype.hasOwnProperty.call(texts, raw)) {
			throw new Error(`Unknown placeholder "{${raw}}"`);
		}

		return texts[raw];
	}
	const format = raw.slice(0, colon).trim();
	if (!Object.prototype.hasOwnProperty.call(FORMATTERS, format)) {
		throw new Error(`Unknown format "${format}" in "{${raw}}"`);
	}

	return FORMATTERS[format](evaluateExpression(raw.slice(colon + 1), scope));
}

export function renderTemplate(template: string, scope: Scope, texts: TemplateTexts = {}): string {
	return template.replace(PLACEHOLDER, (_whole, raw: string) => renderPlaceholder(raw.trim(), scope, texts));
}

/** True when there is no condition, or the condition is not zero. */
export function conditionHolds(when: string | undefined, scope: Scope): boolean {
	return when === undefined || evaluateExpression(when, scope) !== 0;
}

/** Identifiers a template reads through its placeholders. */
export function listTemplateIdentifiers(template: string): string[] {
	return listPlaceholders(template).flatMap((placeholder) =>
		placeholder.expression === undefined ? [] : listIdentifiers(placeholder.expression),
	);
}
