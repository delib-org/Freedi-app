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

	it('the teacher words have every English key in every language', () => {
		const teacher = { teacherHe, teacherAr, teacherDe, teacherEs, teacherFa, teacherNl };
		for (const [lang, dictionary] of Object.entries(teacher)) {
			expect({ lang, missing: missingFrom(dictionary, teacherEn) }).toEqual({ lang, missing: [] });
		}
	});
});
