import m from 'mithril';
import { emptyDraft, problemOf, PROBLEM_FIELD } from '@/lib/feedback/feedbackDraft';
import type { FeedbackDraft, FeedbackField, FeedbackProblem } from '@/lib/feedback/feedbackDraft';
import { feedbackScreenOf } from '@/lib/feedback/feedbackScreen';
import type { FeedbackScreen } from '@/lib/feedback/feedbackScreen';
import { sendFeedback } from '@/lib/feedback/sendFeedback';
import { studentScreen } from '@/lib/studentStage';
import { getUserState, isGoogleSignedIn } from '@/lib/user';

/**
 * The state of the feedback tab. Memory only: phones are shared between
 * students, so nothing typed here may outlive the page or the account.
 */
interface FeedbackState {
	isOpen: boolean;
	status: 'writing' | 'sending' | 'sent';
	draft: FeedbackDraft;
	problem: FeedbackProblem | null;
	/** Whether the feedback just sent had an email or a phone to answer to. */
	sentWithContact: boolean;
	/** Taken when the dialog opens: that is the screen the sender writes about. */
	screen: FeedbackScreen | null;
}

/** A teacher's own address, ready to delete; a student has none. */
function accountEmail(): string {
	return isGoogleSignedIn() ? (getUserState().user?.email ?? '') : '';
}

function freshState(): FeedbackState {
	return {
		isOpen: false,
		status: 'writing',
		draft: emptyDraft(accountEmail()),
		problem: null,
		sentWithContact: false,
		screen: null,
	};
}

export let feedback: FeedbackState = freshState();

export function fieldId(field: FeedbackField): string {
	return `feedback-${field}`;
}

export function hasDraft(): boolean {
	return feedback.status !== 'sent' && feedback.draft.message.trim() !== '';
}

export function openFeedback(): void {
	// Nothing is being written: start clean, with the address of whoever is signed in now.
	if (!hasDraft() && feedback.status !== 'sending') feedback = freshState();
	feedback.isOpen = true;
	feedback.screen = feedbackScreenOf(window.location.pathname, studentScreen());
}

export function closeFeedback(): void {
	feedback.isOpen = false;
}

/** Another account took over the page: the last one's words and phone must not stay. */
export function resetFeedback(): void {
	feedback = freshState();
	m.redraw();
}

export function writeAnother(): void {
	const { screen } = feedback;
	feedback = { ...freshState(), isOpen: true, screen };
}

/** Returns whether the screen has to be redrawn (an error line goes away). */
export function editDraft(field: FeedbackField, value: string): boolean {
	feedback.draft[field] = value;
	if (feedback.problem === null) return false;
	feedback.problem = null;

	return true;
}

function showProblem(problem: FeedbackProblem): void {
	feedback.problem = problem;
	const field = PROBLEM_FIELD[problem];
	if (field) document.getElementById(fieldId(field))?.focus();
}

export async function submitFeedback(): Promise<void> {
	const letter = feedback;
	if (letter.status !== 'writing' || !letter.screen) return;
	const { draft, screen } = letter;
	const problem = problemOf(draft);
	if (problem) {
		showProblem(problem);

		return;
	}
	letter.status = 'sending';
	letter.problem = null;
	const failure = await sendFeedback(draft, screen);
	// The account changed while this was on its way: the form belongs to someone else now.
	if (letter !== feedback) return;
	if (failure) {
		letter.status = 'writing';
		// Drawn first: a field that is still disabled cannot take the focus.
		m.redraw.sync();
		showProblem(failure);
	} else {
		letter.status = 'sent';
		letter.sentWithContact = Boolean(draft.email.trim() || draft.phone.trim());
		letter.draft = emptyDraft();
	}
	m.redraw();
}
