import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Language precedence (Trello nHsk05BA): ?lang=, then the student's own saved
 * choice, then the language the teacher set for the lesson, then Hebrew. The phone's
 * language plays no part. i18n.ts keeps module state, so each test loads a
 * fresh copy against a stubbed browser.
 */

vi.mock('@/lib/deferWork', () => ({ afterLoad: (): void => undefined }));

// Mithril keeps the requestAnimationFrame it finds when it first loads. Node has
// none, so a redraw after a language change would throw outside any test.
vi.hoisted(() => {
	globalThis.requestAnimationFrame = (callback: FrameRequestCallback): number => {
		setTimeout(() => callback(0), 0);

		return 0;
	};
});

const STORAGE_KEY = 'freedi_joinclass_lang';

interface Browser {
	storage: Map<string, string>;
	document: { documentElement: { dir: string; lang: string } };
}

function stubBrowser(options: {
	search?: string;
	saved?: string;
	phoneLanguage?: string;
}): Browser {
	const storage = new Map<string, string>();
	if (options.saved) storage.set(STORAGE_KEY, options.saved);
	const document = { documentElement: { dir: '', lang: '' } };
	vi.stubGlobal('window', {
		location: { search: options.search ?? '' },
		setTimeout: (fn: () => void) => setTimeout(fn, 0),
		requestIdleCallback: undefined,
	});
	vi.stubGlobal('document', document);
	vi.stubGlobal('localStorage', {
		getItem: (k: string) => storage.get(k) ?? null,
		setItem: (k: string, v: string) => void storage.set(k, v),
	});
	vi.stubGlobal('navigator', { language: options.phoneLanguage ?? 'en-US' });

	return { storage, document };
}

async function freshI18n(): Promise<typeof import('../i18n')> {
	vi.resetModules();

	return import('../i18n');
}

describe('language precedence', () => {
	beforeEach(() => {
		vi.resetModules();
	});

	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it('opens in Hebrew on a phone set to English', async () => {
		const { document } = stubBrowser({ phoneLanguage: 'en-US' });
		const i18n = await freshI18n();
		await i18n.initI18n();

		expect(i18n.getLang()).toBe('he');
		expect(document.documentElement.dir).toBe('rtl');
	});

	it('opens in Hebrew on a phone set to another supported language', async () => {
		stubBrowser({ phoneLanguage: 'de-DE' });
		const i18n = await freshI18n();
		await i18n.initI18n();

		expect(i18n.getLang()).toBe('he');
	});

	it('keeps the student own saved choice across a reload', async () => {
		stubBrowser({ saved: 'ar' });
		const i18n = await freshI18n();
		await i18n.initI18n();

		expect(i18n.getLang()).toBe('ar');
	});

	it('saves a choice made with the language button', async () => {
		const { storage } = stubBrowser({});
		const i18n = await freshI18n();
		await i18n.initI18n();
		i18n.setLang('es');
		await vi.waitFor(() => expect(i18n.getLang()).toBe('es'));

		expect(storage.get(STORAGE_KEY)).toBe('es');
	});

	it('lets ?lang= win over the saved choice', async () => {
		stubBrowser({ search: '?lang=nl', saved: 'ar' });
		const i18n = await freshI18n();
		await i18n.initI18n();

		expect(i18n.getLang()).toBe('nl');
	});

	it("follows the teacher's language on a phone whose student chose nothing", async () => {
		stubBrowser({});
		const i18n = await freshI18n();
		await i18n.initI18n();
		i18n.applyStatementLanguage('en');
		await vi.waitFor(() => expect(i18n.getLang()).toBe('en'));
		i18n.applyStatementLanguage('es');
		await vi.waitFor(() => expect(i18n.getLang()).toBe('es'));
	});

	it("keeps the student's own choice when the teacher sets or changes the language", async () => {
		stubBrowser({ saved: 'ar' });
		const i18n = await freshI18n();
		await i18n.initI18n();

		expect(i18n.applyStatementLanguage('en')).toBe(false);
		expect(i18n.applyStatementLanguage('es')).toBe(false);
		expect(i18n.getLang()).toBe('ar');
	});

	it("lets a student change the teacher's language for themselves, for good", async () => {
		const { storage } = stubBrowser({});
		const i18n = await freshI18n();
		await i18n.initI18n();
		i18n.applyStatementLanguage('en');
		await vi.waitFor(() => expect(i18n.getLang()).toBe('en'));
		i18n.setLang('de');
		await vi.waitFor(() => expect(i18n.getLang()).toBe('de'));
		i18n.applyStatementLanguage('en');
		await new Promise((done) => setTimeout(done, 20));

		expect(i18n.getLang()).toBe('de');
		expect(storage.get(STORAGE_KEY)).toBe('de');
	});

	it("keeps the teacher's language when the lesson is read before the words came", async () => {
		stubBrowser({});
		const i18n = await freshI18n();
		const boot = i18n.initI18n();
		i18n.applyStatementLanguage('en');
		await boot;
		await vi.waitFor(() => expect(i18n.getLang()).toBe('en'));
		await new Promise((done) => setTimeout(done, 20));

		expect(i18n.getLang()).toBe('en');
	});

	it('goes back to Hebrew when the teacher takes the language away', async () => {
		stubBrowser({});
		const i18n = await freshI18n();
		await i18n.initI18n();
		i18n.applyStatementLanguage('en');
		await vi.waitFor(() => expect(i18n.getLang()).toBe('en'));
		i18n.releaseLessonLanguage();
		await vi.waitFor(() => expect(i18n.getLang()).toBe('he'));
	});
});
