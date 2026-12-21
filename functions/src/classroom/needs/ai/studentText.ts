/**
 * Pure helpers for text a student typed. The text is data for the model, so
 * characters that hide or reorder what a reader sees are removed first.
 */

/** Control characters, zero-width characters and direction overrides. */
const INVISIBLE_CHARACTERS = /[\p{Cc}\p{Cf}]+/gu;
/** Hebrew points and cantillation marks. */
const HEBREW_MARKS = /[\u0591-\u05BD\u05BF\u05C1\u05C2\u05C4\u05C5\u05C7]/g;
const EDGE_PUNCTUATION = /^[\p{P}\p{S}\s]+|[\p{P}\p{S}\s]+$/gu;
const FINAL_PUNCTUATION = /[.,!?;:\u2026\s]+$/u;

/** NFC, one line, single spaces, nothing invisible. */
export function cleanStudentText(text: string): string {
	return text
		.normalize('NFC')
		.replace(/\s+/gu, ' ')
		.replace(INVISIBLE_CHARACTERS, '')
		.replace(/ +/g, ' ')
		.trim();
}

/** The form under which two sentences count as the same sentence. */
export function comparableText(text: string): string {
	return cleanStudentText(text)
		.replace(HEBREW_MARKS, '')
		.replace(EDGE_PUNCTUATION, '')
		.toLowerCase();
}

/** The form a proposal is hashed under: final punctuation changes no meaning. */
export function hashableText(text: string): string {
	return cleanStudentText(text).replace(FINAL_PUNCTUATION, '');
}

/** Words split on whitespace; a pair joined by a maqaf is one word. */
export function countWords(text: string): number {
	const cleaned = cleanStudentText(text);

	return cleaned === '' ? 0 : cleaned.split(' ').length;
}
