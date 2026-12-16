// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import m from 'mithril';

vi.mock('@/lib/i18n', () => ({
	t: (key: string, params?: Record<string, unknown>): string =>
		params ? `${key}|${JSON.stringify(params)}` : key,
	getLang: () => 'he',
}));
vi.mock('@/lib/sentry', () => ({ captureException: vi.fn() }));
vi.mock('@/lib/firebase', () => ({}));
vi.mock('../classSizeActions', () => ({ rememberUnsavedClassSize: vi.fn() }));
vi.mock('@/lib/lesson', () => ({ startLesson: vi.fn() }));
vi.mock('@/lib/classroom/classSizeApi', () => ({ writeClassSizeOnNewLesson: vi.fn() }));
vi.mock('@/lib/user', () => ({ getUserState: () => ({ user: { uid: 'teacher' } }) }));
const classes = vi.hoisted(() => ({
	loadTeacherClasses: vi.fn(
		(): Promise<{ classId: string; name: string }[]> =>
			Promise.resolve([
				{ classId: 'c1', name: 'ט׳2' },
				{ classId: 'c2', name: 'ח׳1' },
			]),
	),
}));
vi.mock('@/lib/teacherClasses', () => classes);

import { ClassForm, closeClassForm, openClassForm, preferClass } from '../ClassForm';

const settle = async (): Promise<void> => {
	await new Promise((r) => setTimeout(r, 0));
	m.redraw.sync();
};

function mountForm(): HTMLElement {
	const root = document.createElement('div');
	m.mount(root, { view: () => m(ClassForm, { planId: 'p1', gameId: 'g1', onBack: () => {} }) });

	return root;
}

const checked = (root: HTMLElement): string | null =>
	root.querySelector<HTMLInputElement>('[data-class]:checked')?.value ?? null;

beforeEach(() => {
	window.matchMedia = ((query: string) => ({
		matches: false,
		media: query,
		addEventListener: () => {},
		removeEventListener: () => {},
	})) as unknown as typeof window.matchMedia;
	Element.prototype.scrollIntoView = () => {};
	closeClassForm();
	preferClass(undefined);
});

describe('ClassForm with a class chosen ahead (from a class screen)', () => {
	it('opens with that class chosen and the lesson named after it', async () => {
		preferClass('c2');
		openClassForm('g1', 'Game');
		const root = mountForm();
		await settle();
		expect(checked(root)).toBe('c2');
		expect(root.querySelector<HTMLInputElement>('#class-form-name')?.value).toContain('ח׳1');
	});

	it('chooses nothing when the class is no longer hers, and nothing without a preference', async () => {
		preferClass('gone');
		openClassForm('g1', 'Game');
		const root = mountForm();
		await settle();
		expect(checked(root)).toBeNull();

		closeClassForm();
		preferClass(undefined);
		openClassForm('g1', 'Game');
		await settle();
		expect(checked(root)).toBeNull();
	});

	it('drops the class chosen ahead when her classes cannot be read, even after "try again"', async () => {
		classes.loadTeacherClasses.mockImplementationOnce(() => Promise.reject(new Error('offline')));
		preferClass('c2');
		openClassForm('g1', 'Game');
		const root = mountForm();
		await settle();
		expect(root.querySelector('.class-form__error')).not.toBeNull();
		root.querySelector<HTMLButtonElement>('.class-form__error button')?.click();
		await settle();
		expect(root.querySelector('[data-class="c2"]')).not.toBeNull();
		expect(checked(root)).toBeNull();
	});
});
