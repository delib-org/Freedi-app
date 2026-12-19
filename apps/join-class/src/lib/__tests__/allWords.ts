/**
 * Test helper: every word of each language, base and teacher together, as a
 * teacher screen sees them (lib/i18n.ts lays the teacher words over the base).
 */
import baseAr from '@/lib/locales/ar';
import teacherAr from '@/lib/locales/teacher/teacher-ar';
import baseDe from '@/lib/locales/de';
import teacherDe from '@/lib/locales/teacher/teacher-de';
import baseEn from '@/lib/locales/en';
import teacherEn from '@/lib/locales/teacher/teacher-en';
import baseEs from '@/lib/locales/es';
import teacherEs from '@/lib/locales/teacher/teacher-es';
import baseFa from '@/lib/locales/fa';
import teacherFa from '@/lib/locales/teacher/teacher-fa';
import baseHe from '@/lib/locales/he';
import teacherHe from '@/lib/locales/teacher/teacher-he';
import baseNl from '@/lib/locales/nl';
import teacherNl from '@/lib/locales/teacher/teacher-nl';

type Words = Record<string, string>;

export const ar: Words = { ...baseAr, ...teacherAr };
export const de: Words = { ...baseDe, ...teacherDe };
export const en: Words = { ...baseEn, ...teacherEn };
export const es: Words = { ...baseEs, ...teacherEs };
export const fa: Words = { ...baseFa, ...teacherFa };
export const he: Words = { ...baseHe, ...teacherHe };
export const nl: Words = { ...baseNl, ...teacherNl };
