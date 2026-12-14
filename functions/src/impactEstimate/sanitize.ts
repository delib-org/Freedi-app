import { ModelAnswerError } from './types';

/**
 * Cleaning of text a language model wrote, before it is stored for a class to
 * read: no en dash or em dash (product rule for Hebrew text), one line, a
 * bounded length. Pure.
 */

const DASHES = '‒–—―';
const NUMBER_RANGE = new RegExp(`(\\d)\\s*[${DASHES}]\\s*(\\d)`, 'g');
const SPACED_DASH = new RegExp(`\\s+[${DASHES}]\\s+`, 'g');
const ANY_DASH = new RegExp(`[${DASHES}]`, 'g');
const MAQAF = '־';
const ELLIPSIS = '…';
/** A cut closer to the start than this would lose most of the sentence: cut mid-word instead. */
const MIN_KEPT_SHARE = 0.6;

/** "100–200" becomes "100 עד 200"; a dash between phrases becomes a comma; one inside a word, a maqaf. */
export function scrubDashes(text: string): string {
	return text.replace(NUMBER_RANGE, '$1 עד $2').replace(SPACED_DASH, ', ').replace(ANY_DASH, MAQAF);
}

/** One line, single spaces, no dashes. */
export function cleanText(text: string): string {
	return scrubDashes(text).replace(/\s+/g, ' ').trim();
}

/**
 * The explanation page prints the main assumption under its own heading, "ההנחה
 * המרכזית". A card (and a model, copying the cards) opens the sentence with the
 * same words, which would then be read twice: the opening label is dropped.
 */
const ASSUMPTION_LABEL = /^ההנחה המרכזית\s*[:,]?\s*/;

export function withoutAssumptionLabel(text: string): string {
	const body = text.trim().replace(ASSUMPTION_LABEL, '');

	return body === '' ? text.trim() : body;
}

/** At most `max` characters, cut at a word when one is near, with an ellipsis. */
export function clampText(text: string, max: number): string {
	if (text.length <= max) return text;
	const cut = text.slice(0, max - 1);
	const lastSpace = cut.lastIndexOf(' ');
	const kept = lastSpace >= max * MIN_KEPT_SHARE ? cut.slice(0, lastSpace) : cut;

	return kept.replace(/[\s,;:.]+$/, '') + ELLIPSIS;
}

/** A required sentence: a non-empty string, cleaned and clamped. Throws when missing. */
export function requiredText(value: unknown, name: string, max: number): string {
	const text = typeof value === 'string' ? clampText(cleanText(value), max) : '';
	if (text === '') throw new ModelAnswerError(`"${name}" is missing`);

	return text;
}

/** A list of sentences: non-strings and empty ones dropped, at most `maxItems`. Throws when not a list. */
export function textList(
	value: unknown,
	name: string,
	maxItems: number,
	maxLength: number,
): string[] {
	if (!Array.isArray(value)) throw new ModelAnswerError(`"${name}" is not a list`);

	return value
		.filter((item): item is string => typeof item === 'string')
		.map((item) => clampText(cleanText(item), maxLength))
		.filter((item) => item !== '')
		.slice(0, maxItems);
}

/** The model's answer as a plain JSON object. Throws on anything else. */
export function parseJsonObject(raw: string): Record<string, unknown> {
	let parsed: unknown;
	try {
		parsed = JSON.parse(raw.trim());
	} catch {
		throw new ModelAnswerError('The answer is not JSON');
	}
	if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
		throw new ModelAnswerError('The answer is not a JSON object');
	}

	return parsed as Record<string, unknown>;
}
