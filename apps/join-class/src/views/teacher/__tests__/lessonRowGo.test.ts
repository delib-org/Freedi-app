// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import m from 'mithril';
import type { ClassLessonEntry } from '@/lib/joinSubscriptions';

vi.mock('@/lib/i18n', () => ({
	t: (key: string): string => key,
	getLang: () => 'he',
}));
vi.mock('@/lib/sentry', () => ({ captureException: vi.fn() }));
// the row's actions reach Firebase; no test here presses them
vi.mock('@/lib/firebase', () => ({ db: {}, doc: vi.fn(), getDoc: vi.fn() }));
vi.mock('@/lib/classroom/api', () => ({
	classSetLessonStatus: vi.fn(),
	classEnterTableTalk: vi.fn(),
}));
vi.mock('@/lib/store', () => ({ setMainStatementSetting: vi.fn(), setPowerFollowMe: vi.fn() }));
vi.mock('@/lib/removal', () => ({ applyRemoval: vi.fn(() => Promise.resolve()) }));

import { renderLessonRow } from '../LessonRow';

const NOW = Date.now();

function lesson(over: Partial<ClassLessonEntry> = {}): ClassLessonEntry {
	return {
		id: 'l1',
		title: 'בריונות',
		openedInClass: NOW,
		status: 'live',
		stepIndex: 0,
		stepCount: 9,
		createdAt: NOW,
		link: {
			planId: 'p1',
			gameId: 'g1',
			classId: null,
			className: '',
			lessonName: '',
			extraTitle: null,
			legacy: false,
		},
		...over,
	};
}

const settle = async (): Promise<void> => {
	await new Promise((r) => setTimeout(r, 0));
	m.redraw.sync();
};

let root: HTMLElement;
let shown: ClassLessonEntry;
let current: boolean;

async function mountHome(entry: ClassLessonEntry, asCurrent: boolean): Promise<void> {
	shown = entry;
	current = asCurrent;
	window.location.hash = '#!/t';
	m.route(root, '/t', {
		'/t': { view: () => m('ul', renderLessonRow(shown, { current })) },
		'/t/:mid': { view: () => m('p', { 'data-console': m.route.param('mid') }) },
	});
	await settle();
}

beforeEach(() => {
	root = document.createElement('div');
	document.body.appendChild(root);
});

afterEach(() => {
	m.mount(root, null);
	root.remove();
});

describe('the lesson row opens its lesson', () => {
	it('a press on "המשך לשיעור" of a current lesson goes to the lesson console', async () => {
		await mountHome(lesson(), true);
		const go = root.querySelector<HTMLAnchorElement>('.lesson-row--current [data-action="go"]');

		expect(go?.textContent).toBe('teacher.row.continue');
		go?.click();
		await settle();

		expect(m.route.get()).toBe('/t/l1');
		expect(root.querySelector('[data-console="l1"]')).not.toBeNull();
	});

	it('a press on "לשיעור" of an ordinary row goes there too', async () => {
		await mountHome(lesson({ id: 'l2', status: 'ended' }), false);
		const go = root.querySelector<HTMLAnchorElement>('[data-action="go"]');

		expect(go?.textContent).toBe('teacher.row.open');
		go?.click();
		await settle();

		expect(m.route.get()).toBe('/t/l2');
	});

	it('the pill is one stop less for the keyboard: only the named link takes focus', async () => {
		await mountHome(lesson(), true);
		const go = root.querySelector<HTMLAnchorElement>('[data-action="go"]');
		const named = root.querySelector<HTMLAnchorElement>('[data-action="open"]');

		expect(go?.getAttribute('tabindex')).toBe('-1');
		expect(go?.getAttribute('aria-hidden')).toBe('true');
		expect(named?.getAttribute('aria-label')).toContain('teacher.row.for');
		expect(named?.getAttribute('href')).toContain('/t/l1');
	});

	it('a lesson with no class leads with its name; "no class" follows as plain text', async () => {
		await mountHome(lesson(), true);

		expect(root.querySelector('.lesson-row__class')?.textContent).toBe('בריונות');
		expect(root.querySelector('.lesson-row__meta')?.textContent).toContain(
			'teacher.lesson.class_none',
		);
	});

	it('a lesson with a class leads with the class', async () => {
		const withClass = lesson({ link: { ...lesson().link, classId: 'c1', className: 'ט׳2' } });
		await mountHome(withClass, false);

		expect(root.querySelector('.lesson-row__class')?.textContent).toBe('ט׳2');
		expect(root.querySelector('.lesson-row__what')?.textContent).toBe('בריונות');
	});
});
