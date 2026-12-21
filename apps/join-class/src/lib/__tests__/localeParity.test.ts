import { describe, expect, it } from 'vitest';
import en from '@/lib/locales/en';
import he from '@/lib/locales/he';
import ar from '@/lib/locales/ar';
import de from '@/lib/locales/de';
import es from '@/lib/locales/es';
import fa from '@/lib/locales/fa';
import nl from '@/lib/locales/nl';
import teacherEn from '@/lib/locales/teacher/teacher-en';
import teacherHe from '@/lib/locales/teacher/teacher-he';
import teacherAr from '@/lib/locales/teacher/teacher-ar';
import teacherDe from '@/lib/locales/teacher/teacher-de';
import teacherEs from '@/lib/locales/teacher/teacher-es';
import teacherFa from '@/lib/locales/teacher/teacher-fa';
import teacherNl from '@/lib/locales/teacher/teacher-nl';
import needsEn from '@/lib/locales/needs/en';
import needsHe from '@/lib/locales/needs/he';
import needsAr from '@/lib/locales/needs/ar';
import needsDe from '@/lib/locales/needs/de';
import needsEs from '@/lib/locales/needs/es';
import needsFa from '@/lib/locales/needs/fa';
import needsNl from '@/lib/locales/needs/nl';

import doorsEn from '@/lib/locales/doors/doors-en';
import doorsHe from '@/lib/locales/doors/doors-he';
import doorsAr from '@/lib/locales/doors/doors-ar';
import doorsDe from '@/lib/locales/doors/doors-de';
import doorsEs from '@/lib/locales/doors/doors-es';
import doorsFa from '@/lib/locales/doors/doors-fa';
import doorsNl from '@/lib/locales/doors/doors-nl';

function missingFrom(
	dictionary: Record<string, string>,
	source: Record<string, string> = en,
): string[] {
	return Object.keys(source).filter((key) => !(key in dictionary));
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

	it('the needs game has the same words in every language, none of them empty', () => {
		const needs = { needsHe, needsAr, needsDe, needsEs, needsFa, needsNl };
		for (const [lang, dictionary] of Object.entries(needs)) {
			expect({ lang, keys: Object.keys(dictionary) }).toEqual({ lang, keys: Object.keys(needsEn) });
			expect(Object.values(dictionary).every((word) => word.trim())).toBe(true);
		}
	});

	it('the teacher words have every English key in every language', () => {
		const teacher = { teacherHe, teacherAr, teacherDe, teacherEs, teacherFa, teacherNl };
		for (const [lang, dictionary] of Object.entries(teacher)) {
			expect({ lang, missing: missingFrom(dictionary, teacherEn) }).toEqual({ lang, missing: [] });
		}
	});

	it('the two doors have the same words in every language, none of them empty', () => {
		const doors = { doorsHe, doorsAr, doorsDe, doorsEs, doorsFa, doorsNl };
		for (const [lang, dictionary] of Object.entries(doors)) {
			expect({ lang, keys: Object.keys(dictionary) }).toEqual({ lang, keys: Object.keys(doorsEn) });
			expect(Object.values(dictionary).every((word) => word.trim())).toBe(true);
		}
	});

	it('keeps the doors out of the base dictionary: a student who scans the QR never reads them', () => {
		expect(Object.keys(doorsEn).filter((key) => key in en)).toEqual([]);
	});

	it('one name for the teacher’s door: the Hebrew button and the sign-in title are the same words', () => {
		expect(doorsHe['login.title']).toBe('כניסת מורים');
	});
});
