// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import m from 'mithril';
import type { TeacherLibrary } from '@/lib/teacherLibrary';

vi.mock('@/lib/i18n', () => ({
	t: (key: string, params?: Record<string, unknown>): string =>
		params ? `${key}|${JSON.stringify(params)}` : key,
	getLang: () => 'he',
}));
vi.mock('@/lib/sentry', () => ({ captureException: vi.fn() }));
vi.mock('@/lib/firebase', () => ({}));
vi.mock('../classSizeActions', () => ({ rememberUnsavedClassSize: vi.fn() }));
const lessonApi = vi.hoisted(() => ({ startLesson: vi.fn(() => Promise.resolve('new-lesson')) }));
vi.mock('@/lib/lesson', () => lessonApi);
vi.mock('@/lib/classroom/classSizeApi', () => ({ writeClassSizeOnNewLesson: vi.fn() }));
const planned = vi.hoisted(() => ({ game: null as unknown }));
vi.mock('@/lib/classPlans', () => ({
	loadGameWithTitle: () => new Promise((resolve) => setTimeout(() => resolve(planned.game), 0)),
}));
vi.mock('@/lib/user', () => ({
	getUserState: () => ({ user: { uid: 'teacher' } }),
	onBeforeSignOut: vi.fn(),
}));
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
const libraryState = vi.hoisted(() => ({ current: null as unknown }));
vi.mock('@/lib/teacherLibrary', () => ({
	watchLibrary: (_uid: string, onChange: (library: TeacherLibrary) => void) => {
		onChange(libraryState.current as TeacherLibrary);

		return () => undefined;
	},
}));

import { ClassForm } from '../ClassForm';
import {
	closeClassForm,
	openClassForm,
	preferClass,
	setStudentsText,
	switchActivity,
} from '../classFormState';

const settle = async (): Promise<void> => {
	await new Promise((r) => setTimeout(r, 0));
	m.redraw.sync();
};

function lessonWith(createdAt: number, classId: string | null, className: string): unknown {
	return {
		id: `l${createdAt}`,
		createdAt,
		link: {
			planId: 'p1',
			gameId: 'g1',
			classId,
			className,
			lessonName: '',
			extraTitle: null,
			legacy: false,
		},
	};
}

function setLibrary(lessons: unknown[]): void {
	libraryState.current = {
		plans: [{ planId: 'p1', title: 'בריונות' }],
		lessons,
		ready: true,
	};
}

function mountForm(): HTMLElement {
	const root = document.createElement('div');
	document.body.appendChild(root);
	m.mount(root, { view: () => m(ClassForm, { planId: 'p1', gameId: 'g1' }) });

	return root;
}

const classField = (root: HTMLElement): HTMLInputElement =>
	root.querySelector('#class-form-class') as HTMLInputElement;
/** The class that is chosen: the pressed pill, or what is typed. */
const chosenClass = (root: HTMLElement): string =>
	classField(root)?.value ??
	root.querySelector('.class-form__pill[aria-pressed="true"]')?.textContent ??
	'';
const preview = (root: HTMLElement): string =>
	root.querySelector('.class-form__name-value')?.textContent ?? '';

function typeOtherClass(root: HTMLElement, text: string): void {
	root.querySelector<HTMLButtonElement>('[data-action="other-class"]')?.click();
	m.redraw.sync();
	type(classField(root), text);
}

function type(input: HTMLInputElement, text: string): void {
	input.value = text;
	input.dispatchEvent(new Event('input', { bubbles: true }));
	m.redraw.sync();
}

async function openForm(): Promise<HTMLElement> {
	openClassForm('g1', 'בריונות');
	const root = mountForm();
	await settle();

	return root;
}

beforeEach(() => {
	window.matchMedia = ((query: string) => ({
		matches: false,
		media: query,
		addEventListener: () => {},
		removeEventListener: () => {},
	})) as unknown as typeof window.matchMedia;
	document.body.innerHTML = '';
	closeClassForm();
	preferClass(undefined);
	lessonApi.startLesson.mockClear();
	setLibrary([]);
});

describe('ClassForm: which class?', () => {
	it('opens with the class of her most recent lesson, and names the lesson after it', async () => {
		setLibrary([lessonWith(1, 'c1', 'ט׳2'), lessonWith(2, null, 'ט3')]);
		const root = await openForm();

		expect(chosenClass(root)).toBe('ט3');
		expect(preview(root)).toBe('בריונות - ט3');
	});

	it('chooses no class for her when she has no lesson yet', async () => {
		const root = await openForm();
		expect(chosenClass(root)).toBe('');
		root.querySelector<HTMLButtonElement>('[data-action="other-class"]')?.click();
		m.redraw.sync();

		expect(classField(root).getAttribute('placeholder')).toBe('teacher.lesson.class_placeholder');
		expect(preview(root)).toBe('בריונות');
	});

	it('opens with the class she came from (a class screen)', async () => {
		setLibrary([lessonWith(2, null, 'ט3')]);
		preferClass('c2');
		const root = await openForm();

		expect(chosenClass(root)).toBe('ח׳1');
	});

	it('a press on one of her classes chooses it; the name follows the class', async () => {
		const root = await openForm();
		root.querySelector<HTMLButtonElement>('[data-class="c2"]')?.click();
		m.redraw.sync();

		expect(chosenClass(root)).toBe('ח׳1');
		expect(root.querySelector('[data-class="c2"]')?.getAttribute('aria-pressed')).toBe('true');
		expect(preview(root)).toBe('בריונות - ח׳1');
	});

	it('the extra title joins the end of the name', async () => {
		const root = await openForm();
		typeOtherClass(root, 'ט3');
		type(root.querySelector('#class-form-extra') as HTMLInputElement, 'שיעור 2');

		expect(preview(root)).toBe('בריונות - ט3 - שיעור 2');
	});

	it('"another class" opens a name field, with the cursor in it and no pill chosen', async () => {
		setLibrary([lessonWith(2, 'c2', 'ח׳1')]);
		const root = await openForm();
		expect(classField(root)).toBeNull();
		root.querySelector<HTMLButtonElement>('[data-action="other-class"]')?.click();
		m.redraw.sync();

		expect(document.activeElement).toBe(classField(root));
		expect(root.querySelector('[data-class][aria-pressed="true"]')).toBeNull();
	});

	it('"+" and "−" change how many students there are, never below one', async () => {
		const root = await openForm();
		const count = (): string =>
			(root.querySelector('#class-form-students') as HTMLInputElement).value;
		const [fewer, more] = root.querySelectorAll<HTMLButtonElement>('.stepper__button');
		expect(count()).toBe('40');
		more.click();
		m.redraw.sync();
		expect(count()).toBe('41');
		type(root.querySelector('#class-form-students') as HTMLInputElement, '1');
		fewer.click();
		m.redraw.sync();
		expect(count()).toBe('1');
	});

	describe('of a game planned for 28 students', () => {
		beforeEach(() => {
			planned.game = {
				title: 'בריונות',
				snapshot: { questions: [], paragraphs: [], introVideos: [], settings: { classSize: 28 } },
			};
		});
		const count = (root: HTMLElement): HTMLInputElement =>
			root.querySelector('#class-form-students') as HTMLInputElement;

		it('starts with the number of the plan', async () => {
			openClassForm('g1', 'בריונות', 'p1');
			const root = mountForm();
			await settle();
			await settle();

			expect(count(root).value).toBe('28');
		});

		it('keeps a number she typed before the plan was read', async () => {
			openClassForm('g1', 'בריונות', 'p1');
			const root = mountForm();
			m.redraw.sync();
			setStudentsText('31');
			await settle();
			await settle();

			expect(count(root).value).toBe('31');
		});
	});

	it('refuses to start with no class: says so, keeps the cursor in the field', async () => {
		const root = await openForm();
		root.querySelector('form')?.dispatchEvent(new Event('submit', { cancelable: true }));
		await settle();

		expect(lessonApi.startLesson).not.toHaveBeenCalled();
		expect(root.querySelector('#class-form-class-error')?.textContent).toBe(
			'teacher.lesson.class_invalid',
		);
		expect(document.activeElement).toBe(classField(root));
	});

	it('another activity of the plan keeps the class and the number she chose', async () => {
		const root = await openForm();
		root.querySelector<HTMLButtonElement>('[data-class="c2"]')?.click();
		type(root.querySelector('#class-form-students') as HTMLInputElement, '27');
		switchActivity('g2', 'צילום מסך', 'p1');
		m.mount(root, { view: () => m(ClassForm, { planId: 'p1', gameId: 'g2' }) });
		await settle();

		expect(chosenClass(root)).toBe('ח׳1');
		root.querySelector('form')?.dispatchEvent(new Event('submit', { cancelable: true }));
		await settle();
		expect(lessonApi.startLesson).toHaveBeenCalledWith(
			expect.objectContaining({ gameId: 'g2', classId: 'c2' }),
		);
	});

	it('a typed name is a class of her own: no class id, the name and the extra title sent', async () => {
		const root = await openForm();
		typeOtherClass(root, ' ט3 ');
		type(root.querySelector('#class-form-extra') as HTMLInputElement, 'שיעור 2');
		root.querySelector('form')?.dispatchEvent(new Event('submit', { cancelable: true }));
		await settle();

		expect(lessonApi.startLesson).toHaveBeenCalledWith(
			expect.objectContaining({
				planId: 'p1',
				gameId: 'g1',
				classId: null,
				className: 'ט3',
				extraTitle: 'שיעור 2',
			}),
		);
	});

	it('a typed name of a school class of hers is sent as that class', async () => {
		const root = await openForm();
		typeOtherClass(root, 'ט2');
		root.querySelector('form')?.dispatchEvent(new Event('submit', { cancelable: true }));
		await settle();

		expect(lessonApi.startLesson).toHaveBeenCalledWith(
			expect.objectContaining({ classId: 'c1', className: 'ט׳2', extraTitle: '' }),
		);
	});

	it('waits for "try again" when her school classes cannot be read', async () => {
		classes.loadTeacherClasses.mockImplementationOnce(() => Promise.reject(new Error('offline')));
		setLibrary([lessonWith(2, 'c2', 'ח׳1')]);
		const root = await openForm();

		expect(root.querySelector('#class-form-class')).toBeNull();
		root.querySelector<HTMLButtonElement>('.class-form__error button')?.click();
		await settle();
		expect(chosenClass(root)).toBe('ח׳1');
	});
});
