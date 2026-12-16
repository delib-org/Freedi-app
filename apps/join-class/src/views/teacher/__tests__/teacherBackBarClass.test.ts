// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import m from 'mithril';

vi.mock('@/lib/i18n', () => ({
	t: (key: string, params?: Record<string, string>): string => {
		if (key === 'teacher.back.class') return `Class: ${params?.name ?? ''}`;
		if (key === 'teacher.lesson.class_none') return 'No class';

		return key;
	},
}));

import { TeacherBackBar } from '../TeacherBackBar';
import type { TeacherBackBarAttrs } from '../TeacherBackBar';

const mounted: HTMLElement[] = [];

function draw(attrs: TeacherBackBarAttrs): HTMLElement {
	const root = document.createElement('div');
	document.body.appendChild(root);
	mounted.push(root);
	m.mount(root, { view: () => m(TeacherBackBar, attrs) });
	m.redraw.sync();

	return root;
}

afterEach(() => {
	mounted.splice(0).forEach((root) => {
		m.mount(root, null);
		root.remove();
	});
});

describe('the class name on the teacher bar', () => {
	it('shows the class as "Class: X" with a screen-reader label, name isolated for bidi', () => {
		const root = draw({ href: '/t/plans/p1', label: 'Plan', lessonClass: 'ט׳2' });
		const line = root.querySelector('.back-bar__class') as HTMLElement;
		expect(line).not.toBeNull();
		expect(line.getAttribute('aria-label')).toBe('Class: ט׳2');
		expect(line.getAttribute('role')).toBe('group');
		const name = line.querySelector('bdi') as HTMLElement;
		expect(name.textContent).toBe('ט׳2');
		expect(name.getAttribute('dir')).toBe('auto');
		expect(line.textContent).toBe('Class: ט׳2');
	});

	it('a blank class says "no class", in the label too', () => {
		for (const blank of ['', '   ']) {
			const root = draw({ href: '/t/abc', label: 'Lesson', lessonClass: blank });
			const line = root.querySelector('.back-bar__class') as HTMLElement;
			expect(line.textContent).toBe('No class');
			expect(line.getAttribute('aria-label')).toBe('Class: No class');
			expect(line.querySelector('bdi')).toBeNull();
		}
	});

	it('shows no class line on a screen that belongs to no class (list, plan, game, projector)', () => {
		expect(draw({}).querySelector('.back-bar__class')).toBeNull();
		expect(
			draw({ href: '/t/plans/p1', label: 'Plan' }).querySelector('.back-bar__class'),
		).toBeNull();
	});

	it('shows the class once, under the home and back controls, which keep working', () => {
		const root = draw({ href: '/t/abc', label: 'A long lesson name', lessonClass: 'Class 7B' });
		expect(root.querySelectorAll('.back-bar__class')).toHaveLength(1);
		const row = root.querySelector('.back-bar__row') as HTMLElement;
		expect(row.querySelector('[data-action="home"]')).not.toBeNull();
		expect(row.querySelector('[data-action="back"]')).not.toBeNull();
		expect(row.querySelector('.back-bar__class')).toBeNull();
	});

	it('keeps a long name whole in its title and cuts it only by style', () => {
		const long = 'Class '.repeat(30).trim();
		const root = draw({ href: '/t/abc', label: 'L', lessonClass: long });
		const line = root.querySelector('.back-bar__class') as HTMLElement;
		expect(line.getAttribute('title')).toBe(long);
		expect(line.querySelector('bdi')?.textContent).toBe(long);
	});
});
