import { describe, expect, it } from 'vitest';
import m from 'mithril';
import he from '@/lib/locales/he';
import teacherHe from '@/lib/locales/teacher/teacher-he';
import { sectionHead, subHead } from '../planSectionHead';

/** Trello DMMTEOlR: every plan block has a title and a short purpose note. */
describe('sectionHead', () => {
	it('renders the title as the labelled heading and the purpose under it', () => {
		const [title, purpose] = sectionHead('plan-x-title', 'Title', 'What it is for') as m.Vnode[];

		expect(title.tag).toBe('h2');
		expect((title.attrs as { id: string }).id).toBe('plan-x-title');
		expect(purpose.tag).toBe('p');
		expect((purpose.attrs as { className: string }).className).toBe('plan__help');
	});
});

describe('subHead', () => {
	it('is an h3, so the headings under a numbered part stay in order', () => {
		const [title, purpose] = subHead('plan-y-title', 'Title', 'What it is for') as m.Vnode[];

		expect(title.tag).toBe('h3');
		expect((title.attrs as { id: string }).id).toBe('plan-y-title');
		expect(purpose.tag).toBe('p');
	});
});

describe('plan purpose notes', () => {
	const KEYS = [
		'plan.help',
		'plan.game_note',
		'plan.sides.help',
		'plan.challenge.help',
		'plan.intro.help',
		'plan.tables.help',
		'plan.look_help',
	];

	it.each(KEYS)('%s is written in Hebrew', (key) => {
		const text = { ...he, ...teacherHe }[key];

		expect(text).toMatch(/[֐-׿]/);
	});
});
