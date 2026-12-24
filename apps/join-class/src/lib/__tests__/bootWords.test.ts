import { describe, expect, it } from 'vitest';
import { BOOT_WORDS } from '../locales/bootWords';
import en from '../locales/en';
import he from '../locales/he';
import ar from '../locales/ar';
import de from '../locales/de';
import es from '../locales/es';
import fa from '../locales/fa';
import nl from '../locales/nl';

const LOCALES: Record<string, Record<string, string>> = { en, he, ar, de, es, fa, nl };
const ENTRY_KEYS = [
	'entry.connecting',
	'entry.entering',
	'entry.preparing',
	'entry.slow',
	'entry.retry',
] as const;

describe('the entry words', () => {
	it('exist in all seven locales', () => {
		for (const [lang, dictionary] of Object.entries(LOCALES)) {
			for (const key of ENTRY_KEYS) {
				expect({ lang, key, text: typeof dictionary[key] }).toEqual({ lang, key, text: 'string' });
				expect(dictionary[key].length).toBeGreaterThan(0);
			}
		}
	});

	it('the first word written by index.html is the one the app writes next', () => {
		expect(Object.keys(BOOT_WORDS).sort()).toEqual(Object.keys(LOCALES).sort());
		for (const [lang, words] of Object.entries(BOOT_WORDS)) {
			expect(words.connecting).toBe(LOCALES[lang]['entry.connecting']);
		}
	});

	it('say the game, never the lesson, in Hebrew (owner decision D19)', () => {
		expect(he['entry.entering']).toContain('משחק');
		expect(he['entry.preparing']).toContain('משחק');
		for (const key of ENTRY_KEYS) expect(he[key]).not.toContain('שיעור');
	});
});
