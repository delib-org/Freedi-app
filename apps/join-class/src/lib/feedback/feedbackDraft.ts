import {
	APP_FEEDBACK_MESSAGE_MAX,
	APP_FEEDBACK_MESSAGE_MIN,
	isPlausiblePhone,
	phoneNeedsFirstName,
} from '@freedi/shared-types';

/** What the sender has typed. Kept in memory only: phones are shared between students. */
export interface FeedbackDraft {
	message: string;
	email: string;
	phone: string;
	firstName: string;
}
export type FeedbackField = keyof FeedbackDraft;

/** Why a feedback was not sent: a field to fix, or something that is not the sender's doing. */
export type FeedbackProblem =
	| 'empty'
	| 'long'
	| 'email'
	| 'phone'
	| 'name'
	| 'offline'
	| 'limit'
	| 'generic';

/** The field each problem is shown at; the others are shown by the Send button. */
export const PROBLEM_FIELD: Partial<Record<FeedbackProblem, FeedbackField>> = {
	empty: 'message',
	long: 'message',
	email: 'email',
	phone: 'phone',
	name: 'firstName',
};

/** Catches a typo; the server has the last word. */
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function emptyDraft(email = ''): FeedbackDraft {
	return { message: '', email, phone: '', firstName: '' };
}

/** The first thing to fix, in the order of the form, or null when it can be sent. */
export function problemOf(draft: FeedbackDraft): FeedbackProblem | null {
	const length = draft.message.trim().length;
	const email = draft.email.trim();
	const phone = draft.phone.trim();
	if (length < APP_FEEDBACK_MESSAGE_MIN) return 'empty';
	if (length > APP_FEEDBACK_MESSAGE_MAX) return 'long';
	if (email && !EMAIL_PATTERN.test(email)) return 'email';
	if (phone && !isPlausiblePhone(phone)) return 'phone';
	if (phoneNeedsFirstName(draft)) return 'name';

	return null;
}

const SERVER_FIELD_PROBLEMS: Readonly<Record<string, FeedbackProblem>> = {
	email: 'email',
	phone: 'phone',
	firstName: 'name',
};

/** The server answers a refused field with the field's name as the message. */
export function problemOfError(error: unknown): FeedbackProblem {
	const { code = '', message = '' } = (error ?? {}) as { code?: string; message?: string };
	if (code.endsWith('resource-exhausted')) return 'limit';
	if (code.endsWith('unavailable') || code.endsWith('network-request-failed')) return 'offline';
	if (code.endsWith('invalid-argument')) return SERVER_FIELD_PROBLEMS[message] ?? 'generic';

	return 'generic';
}
