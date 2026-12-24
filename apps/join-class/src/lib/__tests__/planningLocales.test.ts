import { describe, expect, it } from 'vitest';
import he from '../locales/planning/he';
import en from '../locales/planning/en';
import ar from '../locales/planning/ar';
import de from '../locales/planning/de';
import es from '../locales/planning/es';
import fa from '../locales/planning/fa';
import nl from '../locales/planning/nl';
import teacherHe from '../locales/teacher/teacher-he';
import teacherNl from '../locales/teacher/teacher-nl';
import { NEEDS_STEP_KEY } from '@freedi/shared-types';

const LANGUAGES = { en, ar, de, es, fa, nl };
const slots = (text: string): string[] => (text.match(/\{\{\w+\}\}/g) ?? []).sort();

describe('the planning words', () => {
	it('exist in all seven languages with the same keys', () => {
		for (const [code, words] of Object.entries(LANGUAGES)) {
			expect(Object.keys(words).sort(), code).toEqual(Object.keys(he).sort());
		}
	});

	it('keep the same {{slots}} in every language', () => {
		for (const [key, text] of Object.entries(he)) {
			for (const [code, words] of Object.entries(LANGUAGES)) {
				expect(slots(words[key]), `${code} ${key}`).toEqual(slots(text));
			}
		}
	});

	it('name the editor in all seven languages, with the same slots', async () => {
		const { default: editorHe } = await import('../locales/needsEditor/he');
		for (const code of Object.keys(LANGUAGES)) {
			const { default: words } = await import(`../locales/needsEditor/${code}.ts`);
			expect(Object.keys(words).sort(), code).toEqual(Object.keys(editorHe).sort());
			for (const [key, text] of Object.entries(editorHe)) {
				expect(slots(words[key]), `${code} ${key}`).toEqual(slots(text));
			}
		}
	});

	it('call this kind of game what the game itself calls it', async () => {
		for (const code of ['he', ...Object.keys(LANGUAGES)]) {
			const { default: words } = await import(`../locales/needs/${code}.ts`);
			const planning = code === 'he' ? he : LANGUAGES[code as keyof typeof LANGUAGES];
			expect(words['needs.kind_name'], code).toBe(planning['classPlan.kind.needs']);
		}
	});

	it('leave no key empty', () => {
		for (const words of [he, ...Object.values(LANGUAGES)]) {
			for (const text of Object.values(words)) expect(text.trim()).not.toBe('');
		}
	});

	it('name every step of the game', () => {
		for (const key of Object.values(NEEDS_STEP_KEY)) {
			expect(he[`plan.steps.name.${key}`]).toBeTruthy();
		}
	});

	it('reach the teacher dictionary, and win over the older words of the same name', () => {
		expect(teacherHe['classPlan.ready']).toBe(he['classPlan.ready']);
		expect(teacherNl['plan.steps.fits']).toBe(nl['plan.steps.fits']);
		expect(teacherHe['teacher.home.title']).toBe('משחקים');
	});

	it('carry no digit in the part titles: the screen numbers them', () => {
		for (const key of ['question', 'sides', 'talk', 'look']) {
			expect(teacherHe[`plan.part.${key}`]).not.toMatch(/[0-9]/);
		}
	});
});
