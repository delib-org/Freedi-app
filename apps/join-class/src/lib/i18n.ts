import m from 'mithril';
import { afterLoad } from '@/lib/deferWork';

/** Runtime i18n for the join app.
 *
 *  No dictionary is bundled into the entry chunk: all seven locales live in
 *  `lib/locales/` and are fetched individually — all seven inline came to
 *  172 kB raw / 44 kB gzipped, of which a given visitor read exactly one.
 *
 *  The fetch is not deferred in the usual sense: `index.html` sniffs the same
 *  signals `detectLanguage()` uses and emits a `<link rel="modulepreload">` for
 *  the matching chunk, so the browser starts it from the preload scanner at the
 *  same moment as the entry bundle rather than a round trip later. Boot then
 *  waits for the dictionary before the first mount, which is why there is no
 *  flash of another language and no LTR→RTL flip. English is the fallback for
 *  keys a locale lacks: it is fetched once the page is idle (or at boot, when
 *  it is the visitor's own language), and until then a missing key shows the
 *  key itself rather than costing the entry bundle ~30 kB for a rare case. */

type LangCode = string;

/** Locale chunks, keyed by code. The `import()` specifiers must stay literal —
 *  a computed specifier would leave Vite unable to see the dependency and it
 *  would fall back to bundling nothing at all. */
export type WordLoaders = Record<string, () => Promise<{ default: Record<string, string> }>>;

const localeLoaders: WordLoaders = {
	en: () => import('@/lib/locales/en'),
	ar: () => import('@/lib/locales/ar'),
	de: () => import('@/lib/locales/de'),
	es: () => import('@/lib/locales/es'),
	fa: () => import('@/lib/locales/fa'),
	he: () => import('@/lib/locales/he'),
	nl: () => import('@/lib/locales/nl'),
};

/** Words only teacher screens draw, in chunks of their own: a student never
 *  downloads them. Literal specifiers, for the same reason as above. */
const teacherLoaders: WordLoaders = {
	en: () => import('@/lib/locales/teacher/teacher-en'),
	ar: () => import('@/lib/locales/teacher/teacher-ar'),
	de: () => import('@/lib/locales/teacher/teacher-de'),
	es: () => import('@/lib/locales/teacher/teacher-es'),
	fa: () => import('@/lib/locales/teacher/teacher-fa'),
	he: () => import('@/lib/locales/teacher/teacher-he'),
	nl: () => import('@/lib/locales/teacher/teacher-nl'),
};

/** Words of the two doors (`/` and `/login`), in chunks of their own: a student who
 *  scans the QR never downloads them. Literal specifiers, for the same reason as above. */
const doorLoaders: WordLoaders = {
	en: () => import('@/lib/locales/doors/doors-en'),
	ar: () => import('@/lib/locales/doors/doors-ar'),
	de: () => import('@/lib/locales/doors/doors-de'),
	es: () => import('@/lib/locales/doors/doors-es'),
	fa: () => import('@/lib/locales/doors/doors-fa'),
	he: () => import('@/lib/locales/doors/doors-he'),
	nl: () => import('@/lib/locales/doors/doors-nl'),
};

/** Dictionaries available right now. Grows as locale chunks land. */
const translations: Record<string, Record<string, string>> = {};

/** Codes with RTL script. `ar`/`fa` are here even though the bundled Assistant
 *  webfont has no Arabic coverage — direction still has to flip; the glyphs
 *  come from the system fallback stack. */
const RTL_LANGS = new Set(['he', 'ar', 'fa']);

function isSupported(lang: string | null | undefined): lang is LangCode {
	return !!lang && (lang === 'en' || lang in localeLoaders);
}

const FALLBACK_LANG = 'en';

/** The language of a visitor who has chosen nothing. The phone's own language
 *  is deliberately not consulted: a class is Hebrew-first, and students on
 *  English-set phones were landing in English. They switch with the language
 *  button; the teacher can lock one language for the whole lesson. */
const DEFAULT_LANG: LangCode = 'he';

const LANG_STORAGE_KEY = 'freedi_joinclass_lang';

const localeRequests = new Map<string, Promise<void>>();

/** Words laid over the base dictionary (the teacher's, the needs game's): what has landed, by language. */
interface WordLayer {
	words: Record<string, Record<string, string>>;
	requests: Map<string, Promise<void>>;
}

/** Filled by `loadWordLayer`: from then on every language brings the words of that layer too. */
const layers = new Map<WordLoaders, WordLayer>();

/** Fetch a locale's dictionary, once. Resolves (rather than rejects) on a
 *  failed chunk load: a visitor who can't reach the locale chunk is better off
 *  reading English than staring at a dead splash screen. */
function loadLocale(lang: string): Promise<void> {
	return Promise.all([
		loadBaseLocale(lang),
		...[...layers.keys()].map((loaders) => loadLayerLocale(loaders, lang)),
	]).then(() => undefined);
}

/** Fetch one language of a layer, once; a failed fetch is tried again next time. */
function loadLayerLocale(loaders: WordLoaders, lang: string): Promise<void> {
	const layer = layers.get(loaders);
	const loader = loaders[lang];
	if (!layer || !loader || layer.words[lang]) return Promise.resolve();

	let request = layer.requests.get(lang);
	if (!request) {
		request = loader()
			.then((mod) => {
				layer.words[lang] = mod.default;
				if (translations[lang]) translations[lang] = { ...translations[lang], ...mod.default };
				if (lang === currentLang || lang === FALLBACK_LANG) {
					notifyLangChange();
					m.redraw();
				}
			})
			.catch(() => {
				layer.requests.delete(lang);
			});
		layer.requests.set(lang, request);
	}

	return request;
}

/** Bring a set of words that is not in the base dictionary. Resolves once its words in the
 *  active language are in hand (or could not be fetched, in which case English is tried). */
export async function loadWordLayer(loaders: WordLoaders): Promise<void> {
	const layer: WordLayer = layers.get(loaders) ?? { words: {}, requests: new Map() };
	layers.set(loaders, layer);
	// During boot the language is known before it is applied: a layer asked for then
	// (the front door's) is fetched beside the base dictionary, not a round trip after it.
	const lang = bootLang ?? currentLang;
	await loadLayerLocale(loaders, lang);
	if (!layer.words[lang]) await loadLocale(FALLBACK_LANG);
	else if (lang !== FALLBACK_LANG) afterLoad(() => void loadLocale(FALLBACK_LANG));
}

/** Called by every teacher route. */
export function loadTeacherWords(): Promise<void> {
	return loadWordLayer(teacherLoaders);
}

/** Called with the front door and teacher sign-in (views/doorRoutes.ts). */
export function loadDoorWords(): Promise<void> {
	return loadWordLayer(doorLoaders);
}

function loadBaseLocale(lang: string): Promise<void> {
	if (translations[lang]) return Promise.resolve();

	const loader = localeLoaders[lang];
	if (!loader) return Promise.resolve();

	let request = localeRequests.get(lang);
	if (!request) {
		request = loader()
			.then((mod) => {
				translations[lang] = [...layers.values()].reduce(
					(words, layer) => ({ ...words, ...layer.words[lang] }),
					mod.default,
				);
				// A dictionary can land after whoever asked for it gave up
				// waiting — the boot timeout below, or a facilitator language
				// push that raced a slow chunk. If it's still the active
				// language, swap the visible strings now. The English fallback
				// landing late matters too: keys another locale lacks showed as
				// raw keys until then.
				if (lang === currentLang || lang === FALLBACK_LANG) {
					notifyLangChange();
					m.redraw();
				}
			})
			.catch(() => {
				// Offline, blocked, or a stale hashed filename after a deploy.
				// `initI18n` then waits briefly for the English fallback instead.
			});
		localeRequests.set(lang, request);
	}

	return request;
}

/** Upper bound on how long the first mount will wait for a locale chunk.
 *  Generous, because the audience this whole change is aimed at is on a slow
 *  link — but not unbounded, so a chunk that never arrives degrades to English
 *  instead of pinning the boot splash forever. */
const LOCALE_BOOT_TIMEOUT_MS = 8000;

/** Extra wait for the English fallback when the visitor's own locale did not arrive. */
const FALLBACK_BOOT_TIMEOUT_MS = 3000;

let currentLang: LangCode = 'en';

/** The visitor's language from the first line of `initI18n` until it is applied. */
let bootLang: LangCode | null = null;

// Did the user make an explicit language choice (via ?lang= or prior setLang)?
// If not, the statement's defaultLanguage is allowed to override the browser
// default on load.
let userExplicitLang = false;

// Tracks whether the active language is currently being forced by the
// facilitator (statement.forceLanguage === true on the main statement or
// the active question). Read by the participant-facing widget so it can
// disable its own language picker and show a "Set by facilitator" chip.
// Cleared as soon as no force flag is active on the relevant docs.
let forcedByAdmin = false;

// The locale a facilitator language push is currently waiting on, if any.
// See `applyStatementLanguage`.
let pendingStatementLang: string | null = null;

type LangChangeListener = () => void;
const langChangeListeners = new Set<LangChangeListener>();

function notifyLangChange(): void {
	for (const listener of langChangeListeners) {
		try {
			listener();
		} catch {
			/* listener errors must not break i18n state for other subscribers */
		}
	}
}

/** Subscribe to language / force-state changes. Used by vanilla-DOM widgets
 *  (the AccessibilityWidget) that live outside Mithril's redraw loop and
 *  need to refresh their labels and lock state when the language flips —
 *  whether the user picked it themselves, the admin pushed a default, or
 *  the admin enabled `forceLanguage`. Returns an unsubscribe function. */
export function onLangChange(listener: LangChangeListener): () => void {
	langChangeListeners.add(listener);

	return () => langChangeListeners.delete(listener);
}

/** True when the active language is being forced by the facilitator.
 *  Participants can still see the picker but it should be disabled with a
 *  "Set by facilitator" indicator so the lack of interactivity is explained. */
export function isLanguageForced(): boolean {
	return forcedByAdmin;
}

/**
 * Drop the facilitator's language lock (the lesson no longer has a language, or
 * this screen is a teacher's own and must not follow it). The language itself
 * stays as it is; only the lock goes, so the picker works again.
 */
export function releaseForcedLanguage(): void {
	if (!forcedByAdmin) return;
	forcedByAdmin = false;
	restoreOwnLanguage();
	notifyLangChange();
}

/** After a lock is lifted: back to the student's own choice (or Hebrew). */
function restoreOwnLanguage(): void {
	const own = detectLanguage().lang;
	if (own === currentLang) return;
	pendingStatementLang = own;
	void loadLocale(own).then(() => {
		pendingStatementLang = null;
		applyLang(own);
		m.redraw();
	});
}

/** Language detection.
 *
 *  Precedence: ?lang= param, then the student's own saved choice, then Hebrew.
 *  The teacher's lock is applied on top of this once the lesson loads
 *  (`applyStatementLanguage`). The device language plays no part.
 *
 *  NOTE: the inline boot script in `index.html` reimplements this same
 *  precedence (see vite-plugin-locale-preload.ts) so it can preload the right
 *  locale chunk before this module has even parsed. If the order changes here,
 *  change it there too. A mismatch is not fatal — it just wastes a preload and
 *  costs the round trip this avoids. */
export function detectLanguage(): { lang: LangCode; explicit: boolean } {
	const params = new URLSearchParams(window.location.search);
	const urlLang = params.get('lang');
	if (isSupported(urlLang)) {
		return { lang: urlLang, explicit: true };
	}

	let stored: string | null = null;
	try {
		stored = localStorage.getItem(LANG_STORAGE_KEY);
	} catch {
		/* storage blocked: behave as if nothing was saved */
	}
	if (isSupported(stored)) {
		return { lang: stored, explicit: true };
	}

	return { lang: DEFAULT_LANG, explicit: false };
}

/** Direction + `lang` attribute only. Split out of `applyLang` so boot can flip
 *  the document to RTL the instant the language is *known*, without waiting for
 *  its dictionary — the splash screen is already on screen at that point and
 *  would otherwise visibly reflow when the strings arrive. */
function applyDocumentLocale(lang: LangCode): void {
	document.documentElement.dir = RTL_LANGS.has(lang) ? 'rtl' : 'ltr';
	document.documentElement.lang = lang;
}

function applyLang(lang: LangCode): void {
	const changed = lang !== currentLang;
	currentLang = lang;
	applyDocumentLocale(lang);
	if (changed) notifyLangChange();
}

/** Resolve the visitor's language and have its dictionary in hand.
 *
 *  Callers must await this before the first render, otherwise a non-English
 *  visitor sees English text for a frame. In practice the wait overlaps with
 *  the Firebase auth handshake that boot performs anyway, and the chunk itself
 *  was already requested by the preload in `index.html`. */
export function initI18n(): Promise<void> {
	const { lang, explicit } = detectLanguage();
	userExplicitLang = explicit;
	bootLang = lang;
	applyDocumentLocale(lang);

	// English is the fallback dictionary: fetch it once the page is idle.
	if (lang !== 'en') afterLoad(() => void loadLocale('en'));

	const timeout = new Promise<void>((resolve) => {
		window.setTimeout(resolve, LOCALE_BOOT_TIMEOUT_MS);
	});

	return Promise.race([loadLocale(lang), timeout])
		.then(() => {
			// The locale timed out or failed: mount with English, not with raw keys.
			if (translations[lang]) return undefined;
			const fallbackTimeout = new Promise<void>((resolve) => {
				window.setTimeout(resolve, FALLBACK_BOOT_TIMEOUT_MS);
			});

			return Promise.race([loadLocale(FALLBACK_LANG), fallbackTimeout]);
		})
		.then(() => {
			bootLang = null;
			applyLang(lang);
		});
}

export function getLang(): LangCode {
	return currentLang;
}

export function setLang(lang: LangCode): void {
	if (!isSupported(lang)) return;
	if (forcedByAdmin) return; // Force flag wins; ignore participant attempts.
	userExplicitLang = true;
	try {
		localStorage.setItem(LANG_STORAGE_KEY, lang);
	} catch {
		/* storage blocked: the choice holds for this visit only */
	}

	// The dictionary may not be here yet (first switch to this language). Hold
	// the swap until it is, so the UI changes language in one step rather than
	// flipping direction first and translating a moment later. The picker the
	// user just clicked stays interactive throughout.
	void loadLocale(lang).then(() => {
		applyLang(lang);
		notifyLangChange(); // Fire even when lang didn't change so consumers can redraw.
		m.redraw();
	});
}

/**
 * Apply the language preference declared on a Statement (typically the
 * question set in the main app). Priority rules:
 *   - statement.forceLanguage === true  →  always wins, even over URL/localStorage
 *   - otherwise, statement.defaultLanguage wins only when the user hasn't
 *     made an explicit choice (URL param or prior setLang)
 * Returns true if the active language changed.
 *
 * Also tracks the force-state into a module-level flag so the participant-facing
 * language button can hide itself while the teacher's lock is on. The flag is only touched
 * when the caller actually carries a language opinion — calls with no
 * `defaultLanguage` are treated as "no opinion" and leave the prior force
 * state intact. This matters because the join app sync's both the main
 * statement *and* the active question independently; the question doc usually
 * has no language fields and shouldn't clobber what the hub set.
 *
 * The returned boolean now means "the active language is changing" rather than
 * "has changed" — when the target locale isn't loaded yet the swap completes a
 * moment later and issues its own redraw. Both call sites ignore the value.
 */
export function applyStatementLanguage(defaultLanguage?: string, forceLanguage?: boolean): boolean {
	if (!defaultLanguage || !isSupported(defaultLanguage)) {
		return false;
	}

	const wasForced = forcedByAdmin;
	const nowForced = forceLanguage === true;
	forcedByAdmin = nowForced;

	// The lock was just lifted: the student's own language returns.
	if (wasForced && !nowForced) {
		restoreOwnLanguage();
		notifyLangChange();
		m.redraw();

		return true;
	}

	// `pendingStatementLang` covers the gap between asking for a locale and its
	// chunk arriving. Without it, the Firestore snapshot handlers that call this
	// — which fire repeatedly — would each queue another swap for a language
	// that is already on its way.
	if (defaultLanguage === currentLang || defaultLanguage === pendingStatementLang) {
		if (wasForced !== nowForced) notifyLangChange();

		return false;
	}

	const shouldApply = forceLanguage === true || !userExplicitLang;
	if (!shouldApply) {
		if (wasForced !== nowForced) notifyLangChange();

		return false;
	}

	pendingStatementLang = defaultLanguage;
	void loadLocale(defaultLanguage).then(() => {
		pendingStatementLang = null;
		applyLang(defaultLanguage);
		m.redraw();
	});

	return true;
}

export function isRTL(): boolean {
	return RTL_LANGS.has(currentLang);
}

export function t(key: string, params?: Record<string, string | number>): string {
	return translate(key, currentLang, params);
}

/** Translate a key using a specific language override, falling back to the
 *  current active language, then English, then the key itself. Useful when
 *  an admin-stored language (e.g. a saved form's formLanguage) must override
 *  the visitor's UI language for a specific section. */
export function translate(
	key: string,
	lang: LangCode | undefined,
	params?: Record<string, string | number>,
): string {
	const override = lang ? translations[lang] : undefined;
	const english = translations.en;
	const active = translations[currentLang] ?? english;
	let text = override?.[key] ?? active?.[key] ?? english?.[key] ?? key;

	if (params) {
		for (const [k, v] of Object.entries(params)) {
			text = text.replace(new RegExp(`\\{\\{${k}\\}\\}`, 'g'), String(v));
		}
	}

	return text;
}

export function getAvailableLanguages(): Array<{ code: string; name: string }> {
	return [
		{ code: 'en', name: 'English' },
		{ code: 'he', name: 'עברית' },
		{ code: 'ar', name: 'العربية' },
		{ code: 'de', name: 'Deutsch' },
		{ code: 'es', name: 'Español' },
		{ code: 'nl', name: 'Nederlands' },
		{ code: 'fa', name: 'فارسی' },
	];
}
