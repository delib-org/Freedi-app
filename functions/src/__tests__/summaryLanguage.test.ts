import {
	findForeignWords,
	renderSingleLanguageRule,
	resolveSummaryLanguage,
} from '../utils/summaryLanguage';

describe('resolveSummaryLanguage', () => {
	it.each([
		['אילו פעולות יחזקו את הקהילה?', 'en', 'he'],
		['אילו פעולות יחזקו את הקהילה?', undefined, 'he'],
		['ماذا نفعل؟', undefined, 'ar'],
		['چه کنیم؟', 'fa', 'fa'],
		['¿Qué hacemos?', 'es', 'es'],
		['What should we do?', 'he', 'en'],
		['What should we do?', undefined, 'en'],
	])('%s asked in %s is summarized in %s', (question, requested, expected) => {
		expect(resolveSummaryLanguage(question, requested)).toBe(expected);
	});
});

describe('findForeignWords', () => {
	it('finds the Spanish word of the Korazim summary', () => {
		expect(
			findForeignWords('כל משפחה חדשה, עם ברכת bienvenida ותמונה', 'לפרסם כל משפחה חדשה', 'he'),
		).toEqual(['bienvenida']);
	});

	it('accepts names that appear in the sources, whatever their case', () => {
		expect(findForeignWords('קבוצת WhatsApp', 'לפתוח קבוצת whatsapp', 'he')).toEqual([]);
	});

	it('does not judge languages written in Latin letters', () => {
		expect(findForeignWords('una bienvenida', '', 'es')).toEqual([]);
	});
});

it('names the one language allowed', () => {
	expect(renderSingleLanguageRule('Hebrew')).toContain('in Hebrew only');
});
