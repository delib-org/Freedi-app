import { describe, expect, it } from 'vitest';
import en from '@/lib/locales/en';
import he from '@/lib/locales/he';
import ar from '@/lib/locales/ar';
import de from '@/lib/locales/de';
import es from '@/lib/locales/es';
import fa from '@/lib/locales/fa';
import nl from '@/lib/locales/nl';

function missingFrom(dictionary: Record<string, string>): string[] {
	return Object.keys(en).filter((key) => !(key in dictionary));
}

describe('locale parity', () => {
	it('Hebrew, the default language, has every English key', () => {
		expect(missingFrom(he)).toEqual([]);
	});

	it('every other locale has every English key too', () => {
		const others = { ar, de, es, fa, nl };
		for (const [lang, dictionary] of Object.entries(others)) {
			expect({ lang, missing: missingFrom(dictionary) }).toEqual({ lang, missing: [] });
		}
	});
});
