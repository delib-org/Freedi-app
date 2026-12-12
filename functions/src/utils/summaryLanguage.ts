/** Keeps an AI summary in the language of the question it summarizes. */

const LANGUAGE_NAMES: Record<string, string> = {
	he: 'Hebrew',
	ar: 'Arabic',
	fa: 'Persian',
	en: 'English',
	es: 'Spanish',
	fr: 'French',
	de: 'German',
	nl: 'Dutch',
};

const HEBREW = /[\u0590-\u05FF]/;
const ARABIC_SCRIPT = /[\u0600-\u06FF]/;
/** Languages not written in Latin letters, where a Latin word stands out. */
const NON_LATIN_LANGUAGES = new Set(['he', 'ar', 'fa']);
/** Runs of Latin letters, accents included. Shorter ones are units and initials. */
const LATIN_WORD = /[A-Za-z\u00C0-\u024F]{3,}/g;

export function languageNameOf(language: string): string {
	return LANGUAGE_NAMES[language] || 'English';
}

/**
 * The language a summary is written in: the question's own. Its script decides
 * first; `requested` (often the admin's interface language) only settles what
 * the script cannot, such as Spanish against English or Persian against Arabic.
 */
export function resolveSummaryLanguage(questionText: string, requested?: string): string {
	if (HEBREW.test(questionText)) return 'he';
	if (ARABIC_SCRIPT.test(questionText)) return requested === 'fa' ? 'fa' : 'ar';
	if (requested && requested in LANGUAGE_NAMES && !NON_LATIN_LANGUAGES.has(requested)) {
		return requested;
	}

	return 'en';
}

export function renderSingleLanguageRule(languageName: string): string {
	return `**LANGUAGE - FOLLOW STRICTLY**:
- Write every word of the summary, headings included, in ${languageName} only. Never mix in a word from any other language.
- If a source text contains a word in another language, translate it into ${languageName}. Keep only proper names (a person, place, product or organisation) as they appear in the source.`;
}

/**
 * Latin-letter words in a Hebrew, Arabic or Persian summary that appear
 * nowhere in the texts it was built from: the model slipped into another
 * language. Always empty for languages written in Latin letters.
 */
export function findForeignWords(summary: string, sourceText: string, language: string): string[] {
	if (!NON_LATIN_LANGUAGES.has(language)) return [];
	const known = new Set((sourceText.match(LATIN_WORD) ?? []).map((word) => word.toLowerCase()));
	const foreign = (summary.match(LATIN_WORD) ?? []).filter(
		(word) => !known.has(word.toLowerCase()),
	);

	return [...new Set(foreign)];
}
