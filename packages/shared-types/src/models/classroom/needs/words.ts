/**
 * Needs game: counting and limiting what students write.
 * Pure. The 45-word limit (brief D23) is separate from the hard character cap, and
 * neither touches CLASS_PROPOSAL_MAX_LENGTH (280), which is the other game's limit.
 */

/** Words a group proposal may hold (brief D23). The plan may set another number. */
export const NEEDS_PROPOSAL_MAX_WORDS = 45;
/** Hard cap on a proposal's characters, whatever its word count. Not the 280 of the other game. */
export const NEEDS_PROPOSAL_MAX_CHARS = 600;
/** One raw need: a single sentence. */
export const NEEDS_RAW_NEED_MAX_CHARS = 200;
/** A question a group writes for itself: a single sentence. */
export const NEEDS_OWN_QUESTION_MAX_CHARS = 200;
/** A class need's text after the mix (brief: at most 10 words; code allows a little more). */
export const NEEDS_CLASS_NEED_MAX_CHARS = 80;

/** Hebrew maqaf (U+05BE) joins two words into one. It is not whitespace, so it never splits. */
export const HEBREW_MAQAF = '\u05BE';

const LETTER_OR_DIGIT = /[\p{L}\p{N}]/u;

/** Whitespace runs (line breaks too) become one space; ends trimmed. */
export function flattenWhitespace(text: string): string {
	return text.replace(/\s+/gu, ' ').trim();
}

/**
 * Words in a text: pieces between whitespace that hold at least one letter or digit.
 * A maqaf-joined pair ("בית־ספר") is one word. A lone dash or emoji is not a word.
 */
export function countWords(text: string): number {
	return flattenWhitespace(text)
		.split(' ')
		.filter((piece) => LETTER_OR_DIGIT.test(piece)).length;
}

export type TextProblem = 'empty' | 'too-many-words' | 'too-many-chars';

export type TextCheck =
	| { ok: true; text: string; words: number }
	| { ok: false; problem: TextProblem; words: number };

export interface TextLimits {
	maxWords: number;
	maxChars: number;
}

/** Flattens, then checks the three limits in a fixed order: empty, characters, words. */
export function checkText(raw: unknown, limits: TextLimits): TextCheck {
	const text = typeof raw === 'string' ? flattenWhitespace(raw) : '';
	const words = countWords(text);
	if (words === 0) return { ok: false, problem: 'empty', words };
	if (text.length > limits.maxChars) return { ok: false, problem: 'too-many-chars', words };
	if (words > limits.maxWords) return { ok: false, problem: 'too-many-words', words };

	return { ok: true, text, words };
}

/** A group proposal's text against the plan's word limit and the hard character cap. */
export function checkProposalText(
	raw: unknown,
	maxWords: number = NEEDS_PROPOSAL_MAX_WORDS,
): TextCheck {
	return checkText(raw, { maxWords, maxChars: NEEDS_PROPOSAL_MAX_CHARS });
}

/** One raw need: one sentence, at most NEEDS_RAW_NEED_MAX_CHARS characters. */
export function checkRawNeedText(raw: unknown): TextCheck {
	return checkText(raw, { maxWords: Number.POSITIVE_INFINITY, maxChars: NEEDS_RAW_NEED_MAX_CHARS });
}

/** A group's own question, at most NEEDS_OWN_QUESTION_MAX_CHARS characters. */
export function checkOwnQuestionText(raw: unknown): TextCheck {
	return checkText(raw, {
		maxWords: Number.POSITIVE_INFINITY,
		maxChars: NEEDS_OWN_QUESTION_MAX_CHARS,
	});
}

const TRAILING_PUNCTUATION = /[\s.,;:!?…"'”’)\]]+$/u;

/**
 * The text a check is cached under: NFC, trimmed, single spaces, final punctuation
 * dropped. The server hashes this string; the hash itself needs a crypto library, which
 * a package shared with browsers does not carry.
 */
export function normalizeForHash(text: string): string {
	return flattenWhitespace(text.normalize('NFC')).replace(TRAILING_PUNCTUATION, '');
}
