import { describe, expect, it } from 'vitest';
import he from '@/lib/locales/estimate/he';
import en from '@/lib/locales/estimate/en';
import ar from '@/lib/locales/estimate/ar';
import de from '@/lib/locales/estimate/de';
import es from '@/lib/locales/estimate/es';
import fa from '@/lib/locales/estimate/fa';
import nl from '@/lib/locales/estimate/nl';
import allHe from '@/lib/locales/he';
import allEn from '@/lib/locales/en';

const SLICES: Record<string, Record<string, string>> = { he, en, ar, de, es, fa, nl };
const KEYS = Object.keys(he).sort();
const PARAMS = /\{\{\w+\}\}/g;
const DASHES = /[–—]/;

describe('impact estimate strings', () => {
	it('all seven languages have the same keys, none empty', () => {
		expect(KEYS.length).toBeGreaterThan(50);
		for (const [lang, slice] of Object.entries(SLICES)) {
			expect({ lang, keys: Object.keys(slice).sort() }).toEqual({ lang, keys: KEYS });
			const empty = Object.entries(slice).filter(([, value]) => value.trim() === '');
			expect({ lang, empty }).toEqual({ lang, empty: [] });
		}
	});

	it('every language keeps the parameters of the Hebrew string', () => {
		for (const [lang, slice] of Object.entries(SLICES)) {
			for (const key of KEYS) {
				const want = (he[key].match(PARAMS) ?? []).sort();
				expect({ lang, key, params: (slice[key].match(PARAMS) ?? []).sort() }).toEqual({
					lang,
					key,
					params: want,
				});
			}
		}
	});

	it('no em dash or en dash in Hebrew, Arabic or Farsi', () => {
		for (const lang of ['he', 'ar', 'fa']) {
			const dashed = Object.entries(SLICES[lang]).filter(([, value]) => DASHES.test(value));
			expect({ lang, dashed }).toEqual({ lang, dashed: [] });
		}
	});

	it('the slice ships inside the language file', () => {
		expect(allHe['estimate.label']).toBe('הערכה');
		expect(allHe['estimate.why']).toBe('למה?');
		expect(allEn['console.estimate.group']).toBe('Impact estimate');
	});
});
