// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import m from 'mithril';
import words from '@/lib/locales/feedback/feedback-en';

const account = vi.hoisted(() => ({ teacher: false }));
const sendFeedback = vi.hoisted(() => vi.fn());
vi.mock('@/lib/user', () => ({
	isGoogleSignedIn: () => account.teacher,
	getUserState: () => ({ user: { email: 'teacher@example.com' } }),
}));
vi.mock('@/lib/studentStage', () => ({ studentScreen: () => 'vote' }));
vi.mock('@/lib/feedback/sendFeedback', () => ({ sendFeedback }));

import { FeedbackDialog } from '../FeedbackDialog';
import { feedback, hasDraft, openFeedback, resetFeedback } from '../feedbackState';

let host: HTMLElement;

function open(): void {
	openFeedback();
	m.redraw.sync();
}

function type(field: string, value: string): void {
	const input = host.querySelector<HTMLInputElement>(`#feedback-${field}`)!;
	input.value = value;
	input.dispatchEvent(new Event('input', { bubbles: true }));
}

async function send(): Promise<void> {
	host.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
	await new Promise((resolve) => setTimeout(resolve, 0));
	m.redraw.sync();
}

describe('FeedbackDialog', () => {
	beforeEach(() => {
		account.teacher = false;
		sendFeedback.mockReset().mockResolvedValue(null);
		window.history.replaceState(null, '', '/m/lesson-1');
		host = document.body.appendChild(document.createElement('div'));
		resetFeedback();
		m.mount(host, { view: () => m(FeedbackDialog, { words }) });
	});

	afterEach(() => {
		m.mount(host, null);
		host.remove();
	});

	it('asks for a first name when a phone was given, and sends nothing', async () => {
		open();
		type('message', 'The vote is stuck');
		type('phone', '0501234567');
		await send();

		expect(host.textContent).toContain(words.problems.name);
		expect(document.activeElement?.id).toBe('feedback-firstName');
		expect(sendFeedback).not.toHaveBeenCalled();
	});

	it('sends the words with the screen, thanks, and forgets the contact details', async () => {
		open();
		type('message', 'The vote is stuck');
		type('phone', '0501234567');
		type('firstName', 'Dana');
		await send();

		expect(sendFeedback).toHaveBeenCalledWith(
			{ message: 'The vote is stuck', email: '', phone: '0501234567', firstName: 'Dana' },
			{ screen: 'student.vote', path: '/m/lesson-1', statementId: 'lesson-1' },
		);
		expect(host.textContent).toContain(words.sentTitle);
		expect(host.textContent).toContain(words.sentContact);
		expect(feedback.draft.phone).toBe('');
	});

	it('keeps the words when sending fails', async () => {
		sendFeedback.mockResolvedValue('offline');
		open();
		type('message', 'The vote is stuck');
		await send();

		expect(host.textContent).toContain(words.problems.offline);
		expect(host.querySelector<HTMLTextAreaElement>('textarea')!.value).toBe('The vote is stuck');
	});

	it('keeps a draft when closed, until another account takes over', () => {
		open();
		type('message', 'Half a sent');
		host.querySelector<HTMLButtonElement>('.feedback__close')!.click();
		expect(hasDraft()).toBe(true);

		open();
		expect(feedback.draft.message).toBe('Half a sent');

		resetFeedback();
		expect(hasDraft()).toBe(false);
	});

	it("fills in a teacher's own address, and leaves a student's empty", () => {
		open();
		expect(feedback.draft.email).toBe('');

		resetFeedback();
		account.teacher = true;
		open();
		expect(feedback.draft.email).toBe('teacher@example.com');
	});
});
