// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import m from 'mithril';
import type { Statement } from '@freedi/shared-types';

/** The teacher writes or changes the side question while the class is choosing a side. */

const saveLessonDetails = vi.hoisted(() => vi.fn((..._args: unknown[]) => Promise.resolve()));
vi.mock('@/lib/i18n', () => ({ t: (key: string) => key, isRTL: () => true }));
vi.mock('@/lib/firebase', () => ({}));
vi.mock('../planApi', () => ({ saveLessonDetails }));

const { SideQuestionPanel } = await import('../SideQuestionPanel');
const { resetConsoleState, consoleState } = await import('../consoleState');

let root: HTMLElement;
let main: Statement;

const lesson = (sideQuestion?: string): Statement =>
	({ statementId: 'm1', statementSettings: { sideQuestion } }) as unknown as Statement;
const el = <T extends HTMLElement>(sel: string): T => root.querySelector(sel) as T;
const settle = async (): Promise<void> => {
	await new Promise((resolve) => setTimeout(resolve, 0));
	m.redraw.sync();
};

function open(): void {
	el('[data-testid="side-question-edit"]').click();
	m.redraw.sync();
}

function type(text: string): void {
	const input = el<HTMLInputElement>('input');
	input.value = text;
	input.dispatchEvent(new Event('input', { bubbles: true }));
	m.redraw.sync();
}

async function submit(): Promise<void> {
	el('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
	await settle();
}

beforeEach(() => {
	vi.clearAllMocks();
	resetConsoleState('m1');
	main = lesson();
	root = document.createElement('div');
	document.body.appendChild(root);
	m.mount(root, { view: () => m(SideQuestionPanel, { main }) });
});

afterEach(() => {
	m.mount(root, null);
	root.remove();
});

describe('SideQuestionPanel', () => {
	it('shows the usual question as the title and offers to write one', () => {
		expect(el('h2').textContent).toBe('side.title');
		expect(root.textContent).toContain('console.side_question.write');
	});

	it('shows the lesson’s own question as the title and offers to change it', () => {
		main = lesson('Must Dana tell?');
		m.redraw.sync();
		expect(el('h2').textContent).toBe('Must Dana tell?');
		expect(root.textContent).toContain('console.side_question.change');
	});

	it('saves the trimmed question on the lesson, closes, and gives focus back', async () => {
		open();
		expect(document.activeElement).toBe(el('input'));
		type('  Who is right?  ');
		await submit();
		expect(saveLessonDetails).toHaveBeenCalledWith('m1', { sideQuestion: 'Who is right?' });
		expect(root.querySelector('form')).toBeNull();
		expect(document.activeElement).toBe(el('[data-testid="side-question-edit"]'));
	});

	it('an emptied question goes back to the usual one', async () => {
		main = lesson('Old');
		m.redraw.sync();
		open();
		expect(el<HTMLInputElement>('input').value).toBe('Old');
		type('');
		await submit();
		expect(saveLessonDetails).toHaveBeenCalledWith('m1', { sideQuestion: '' });
	});

	it('writes nothing when nothing changed, or on Escape', async () => {
		main = lesson('Same');
		m.redraw.sync();
		open();
		await submit();
		open();
		type('Other');
		el('input').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
		m.redraw.sync();
		expect(root.querySelector('form')).toBeNull();
		expect(saveLessonDetails).not.toHaveBeenCalled();
	});

	it('a failed save keeps the form and the words, and the console says it failed', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => undefined);
		saveLessonDetails.mockRejectedValueOnce(new Error('offline'));
		open();
		type('Keep me');
		await submit();
		expect(el<HTMLInputElement>('input').value).toBe('Keep me');
		expect(consoleState.failure).not.toBeNull();
	});
});
