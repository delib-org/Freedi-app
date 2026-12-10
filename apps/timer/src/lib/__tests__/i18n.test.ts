import { LANGS, dirFor, fill, pickLang, stringsFor } from '../i18n';

describe('i18n', () => {
	const englishKeys = Object.keys(stringsFor('en')).sort();

	it.each(LANGS)('%s has every string, none empty', (lang) => {
		const strings = stringsFor(lang);

		expect(Object.keys(strings).sort()).toEqual(englishKeys);
		for (const value of Object.values(strings)) expect(value.trim()).not.toBe('');
	});

	it('reads right-to-left for Hebrew, Arabic and Persian only', () => {
		expect(dirFor('he')).toBe('rtl');
		expect(dirFor('ar')).toBe('rtl');
		expect(dirFor('fa')).toBe('rtl');
		expect(dirFor('en')).toBe('ltr');
		expect(dirFor('de')).toBe('ltr');
	});

	it('prefers the link, then the saved choice, then the browser', () => {
		expect(pickLang('ar', 'en', ['de'])).toBe('ar');
		expect(pickLang(null, 'en', ['de'])).toBe('en');
		expect(pickLang('xx', null, ['de-AT', 'en'])).toBe('de');
		expect(pickLang(null, null, ['iw-IL'])).toBe('he');
		expect(pickLang(null, null, ['ja'])).toBe('he');
	});

	it.each(LANGS)('%s keeps the placeholders of every template', (lang) => {
		const strings = stringsFor(lang);

		expect(strings.phaseN).toContain('{n}');
		expect(strings.removePhase).toContain('{name}');
		expect(strings.phasesFull).toContain('{max}');
	});

	it('fills placeholders and leaves unknown ones', () => {
		expect(fill('Phase {n}', { n: 2 })).toBe('Phase 2');
		expect(fill('{a} {b}', { a: 'x' })).toBe('x {b}');
	});
});
