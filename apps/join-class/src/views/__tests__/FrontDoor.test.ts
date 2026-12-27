// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import m from 'mithril';

vi.mock('@/lib/i18n', () => ({ t: (key: string) => key, isRTL: () => true }));
vi.mock('@/views/doorReturn', () => ({ ReturnToGame: { view: () => null } }));

import { FrontDoor } from '../FrontDoor';
import { mountSmoke, type Mounted } from './mountSmoke';

let mounted: Mounted | null = null;
let params: Record<string, string> = {};
const routeSet = vi.fn();

function open(query: Record<string, string> = {}): HTMLElement {
	params = query;
	mounted = mountSmoke(() => m(FrontDoor));

	return mounted.root;
}

function codeBox(root: HTMLElement): HTMLInputElement {
	const input = root.querySelector<HTMLInputElement>('#door-code');
	if (!input) throw new Error('the code box is not on the page');

	return input;
}

function type(root: HTMLElement, text: string): void {
	const input = codeBox(root);
	input.value = text;
	input.dispatchEvent(new Event('input', { bubbles: true }));
	m.redraw.sync();
}

function submit(root: HTMLElement): void {
	root
		.querySelector('form')
		?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
	m.redraw.sync();
}

describe('FrontDoor', () => {
	beforeEach(() => {
		m.route.prefix = '';
		routeSet.mockReset();
		vi.spyOn(m.route, 'set').mockImplementation(routeSet);
		vi.spyOn(m.route, 'param').mockImplementation(((name: string) => params[name]) as never);
	});

	afterEach(() => {
		mounted?.unmount();
		mounted = null;
		vi.restoreAllMocks();
	});

	it('shows the logo once, with its name, and never mirrored', () => {
		const root = open();
		const logos = root.querySelectorAll<HTMLImageElement>('img[alt="WizCol"]');

		expect(logos).toHaveLength(1);
		expect(logos[0].getAttribute('src')).toBe('/wizcol-lockup-360.webp');
		// The box is reserved before the file lands: nothing jumps.
		expect(logos[0].getAttribute('width')).toBe('360');
		expect(logos[0].getAttribute('height')).toBe('230');
	});

	it("leads with the student's door: the page's one headline labels the code box", () => {
		const root = open();
		const form = root.querySelector('form.front-door__student');

		expect(root.querySelectorAll('h1')).toHaveLength(1);
		expect(root.querySelector('h1 > label[for="door-code"]')?.textContent).toBe('front.code.label');
		expect(form?.querySelector('button[type="submit"]')?.textContent).toBe('door.code.enter');
		expect(form?.querySelectorAll('.code-box__tile')).toHaveLength(6);
		expect(form?.querySelector('.code-box__tiles')?.getAttribute('aria-hidden')).toBe('true');
	});

	it("keeps the teacher's door on the same screen, after the code, named as the sign-in screen is", () => {
		const root = open();
		const teacher = root.querySelector<HTMLAnchorElement>('a.front-door__start');
		const form = root.querySelector('form.front-door__student');

		expect(teacher?.textContent).toBe('login.title');
		expect(teacher?.getAttribute('href')).toBe('/t');
		expect(
			teacher && form && form.compareDocumentPosition(teacher) & Node.DOCUMENT_POSITION_FOLLOWING,
		).toBeTruthy();
	});

	it('hides the scenery from screen readers', () => {
		const root = open();

		expect(root.querySelector('.door-sky')?.getAttribute('aria-hidden')).toBe('true');
		expect(root.querySelector('.front-door__teacher-mark')?.getAttribute('aria-hidden')).toBe(
			'true',
		);
	});

	it('draws each digit on its own tile', () => {
		const root = open();
		const drawn = (): string[] =>
			Array.from(root.querySelectorAll('.code-box__tile')).map((tile) => tile.textContent ?? '');

		type(root, '482');

		expect(drawn()).toEqual(['4', '8', '2', '', '', '']);
		expect(codeBox(root).value).toBe('482');
	});

	it('keeps the hidden caret after the last digit when the box is tapped', () => {
		const root = open();
		type(root, '482');
		const input = codeBox(root);
		input.setSelectionRange(1, 1);

		input.dispatchEvent(new MouseEvent('click', { bubbles: true }));

		expect([input.selectionStart, input.selectionEnd]).toEqual([3, 3]);
	});

	it('marks the next tile to fill, and none once the code is whole', () => {
		const root = open();
		const next = (): number =>
			Array.from(root.querySelectorAll('.code-box__tile')).findIndex((tile) =>
				tile.classList.contains('code-box__tile--next'),
			);

		expect(next()).toBe(0);
		type(root, '48');
		expect(next()).toBe(2);
		type(root, '482913');
		expect(next()).toBe(-1);
	});

	it('does not take focus on a plain arrival (no keyboard over the headline)', () => {
		const root = open();

		expect(document.activeElement).not.toBe(codeBox(root));
	});

	it('keeps only digits and enters by itself on the sixth', () => {
		const root = open();

		type(root, '48a2 9');
		expect(codeBox(root).value).toBe('4829');
		expect(routeSet).not.toHaveBeenCalled();

		type(root, '482 913');
		expect(routeSet).toHaveBeenCalledWith('/c/482913');
	});

	it('never keeps more than six digits', () => {
		const root = open();

		type(root, '4829137');

		expect(codeBox(root).value).toBe('482913');
		expect(routeSet).toHaveBeenCalledWith('/c/482913');
	});

	it('Enter with fewer than six digits stays and marks the field', () => {
		const root = open();

		type(root, '123');
		submit(root);

		expect(routeSet).not.toHaveBeenCalled();
		expect(codeBox(root).getAttribute('aria-invalid')).toBe('true');
		expect(root.querySelector('.code-box')?.classList.contains('code-box--invalid')).toBe(true);
		expect(document.activeElement).toBe(codeBox(root));
	});

	it('shows a code that came back unknown, selected, and does not send it again', () => {
		const root = open({ code: '482913', error: 'unknown' });
		const input = codeBox(root);

		expect(input.value).toBe('482913');
		expect(document.activeElement).toBe(input);
		expect(input.getAttribute('aria-describedby')).toBe('door-error');
		expect(root.querySelector('#door-error[role="alert"]')?.textContent).toContain(
			'lesson.code.unknown.title',
		);
		expect(routeSet).not.toHaveBeenCalled();

		type(root, '482913');
		expect(routeSet).not.toHaveBeenCalled();

		type(root, '482914');
		expect(routeSet).toHaveBeenCalledWith('/c/482914');
	});

	it('says so when the lesson could not be reached offline', () => {
		const root = open({ code: '482913', error: 'offline' });

		expect(root.querySelector('.door__error-title')?.textContent).toBe('lesson.code.offline');
		expect(root.querySelector('.door__error-body')).toBeNull();
	});

	it('tells a student who tried too many codes to wait', () => {
		const root = open({ code: '482913', error: 'tooMany' });

		expect(root.querySelector('.door__error-title')?.textContent).toBe('lesson.code.tooMany');
		expect(root.querySelector('.door__error-body')).toBeNull();
	});
});
