import { describe, expect, it } from 'vitest';
import ar from '@/lib/locales/ar';
import de from '@/lib/locales/de';
import en from '@/lib/locales/en';
import es from '@/lib/locales/es';
import fa from '@/lib/locales/fa';
import he from '@/lib/locales/he';
import nl from '@/lib/locales/nl';

const KEYS = [
	'opening.name_prompt.confirm',
	'opening.name_confirm',
	'opening.name_hint.confirm',
	'opening.name_in_use',
];

/** Trello blAOdcXq: the words of the name form exist everywhere, and the name lands in them. */
describe('the words of confirming a name', () => {
	it.each(Object.entries({ ar, de, en, es, fa, he, nl }))('%s', (_lang, words) => {
		for (const key of KEYS) expect(words[key]).toBeTruthy();
		expect(words['opening.name_prompt.confirm']).toContain('{{name}}');
	});
});
