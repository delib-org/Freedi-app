import { DICTIONARY, type BaseStrings, type Lang } from './strings';
import { PHASE_DICTIONARY, type PhaseStrings } from './stringsPhases';
import { INSTALL_DICTIONARY, type InstallStrings } from './stringsInstall';

export { fill } from './stringsPhases';
export type { Lang };
export type Strings = BaseStrings & PhaseStrings & InstallStrings;

export const LANGS: readonly Lang[] = ['he', 'en', 'ar', 'fa', 'de', 'es', 'nl'];

export const LANG_NAMES: Record<Lang, string> = {
	en: 'English',
	he: 'עברית',
	ar: 'العربية',
	fa: 'فارسی',
	de: 'Deutsch',
	es: 'Español',
	nl: 'Nederlands',
};

export const DEFAULT_LANG: Lang = 'he';

const RTL_LANGS: ReadonlySet<Lang> = new Set<Lang>(['he', 'ar', 'fa']);

export function isLang(value: string | null | undefined): value is Lang {
	return typeof value === 'string' && (LANGS as readonly string[]).includes(value);
}

/** `?lang=`, then the saved choice, then the browser's languages, then Hebrew. */
export function pickLang(
	query: string | null,
	saved: string | null,
	browser: readonly string[],
): Lang {
	if (isLang(query)) return query;
	if (isLang(saved)) return saved;
	for (const tag of browser) {
		const base = tag.toLowerCase().split('-')[0];

		if (base === 'iw') return 'he';
		if (isLang(base)) return base;
	}

	return DEFAULT_LANG;
}

export function stringsFor(lang: Lang): Strings {
	return { ...DICTIONARY[lang], ...PHASE_DICTIONARY[lang], ...INSTALL_DICTIONARY[lang] };
}

export function dirFor(lang: Lang): 'rtl' | 'ltr' {
	return RTL_LANGS.has(lang) ? 'rtl' : 'ltr';
}
