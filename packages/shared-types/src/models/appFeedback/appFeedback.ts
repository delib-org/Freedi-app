import {
	object,
	string,
	boolean,
	number,
	optional,
	picklist,
	pipe,
	trim,
	minLength,
	maxLength,
	email,
	regex,
	type InferOutput,
} from 'valibot';

/**
 * Feedback a user sends from inside an app: their words, where they were, and
 * optional contact details. Shared by the client (apps/join-class/src/lib/feedback)
 * and the `submitAppFeedback` callable, so the two cannot drift apart.
 *
 * Stored in `appFeedback`, which no client may read: it holds phone numbers and
 * addresses, and many Class users are minors. The older `feedback` collection is
 * readable by every signed-in user, so it is not used here.
 */

/** Where every feedback is emailed. */
export const APP_FEEDBACK_RECIPIENT = 'tal.yaron@wizcol.com';

/** The apps that have a feedback tab. Add one here to open the callable to it. */
export const AppFeedbackAppSchema = picklist(['class']);
export type AppFeedbackApp = InferOutput<typeof AppFeedbackAppSchema>;

export const APP_FEEDBACK_MESSAGE_MIN = 2;
export const APP_FEEDBACK_MESSAGE_MAX = 4000;
export const APP_FEEDBACK_NAME_MAX = 60;
export const APP_FEEDBACK_EMAIL_MAX = 254;
const CONTEXT_LONG_MAX = 300;
const CONTEXT_SHORT_MAX = 64;
/** Firestore ids never hold a slash; a client-sent one would change the document path. */
const DOCUMENT_ID_PATTERN = /^[^/]+$/;

/**
 * A phone number as people type it: 7 to 15 digits (15 is the E.164 limit) with
 * spaces, dashes, dots, brackets and a leading +.
 */
const PHONE_PATTERN = /^(?=(?:\D*\d){7,15}\D*$)\+?[\d\s().-]{7,25}$/;

export function isPlausiblePhone(value: string): boolean {
	return PHONE_PATTERN.test(value.trim());
}

/** Someone who leaves a phone number must say who to ask for. */
export function phoneNeedsFirstName(contact: { phone?: string; firstName?: string }): boolean {
	return Boolean(contact.phone?.trim()) && !contact.firstName?.trim();
}

const longText = optional(pipe(string(), maxLength(CONTEXT_LONG_MAX)));
const shortText = optional(pipe(string(), maxLength(CONTEXT_SHORT_MAX)));

/** What the app attaches by itself. All of it is client-supplied, hence the caps. */
export const AppFeedbackContextSchema = object({
	/** Stable key of the screen, e.g. `student.vote`. */
	screen: shortText,
	path: longText,
	/** The lesson (or other top statement) that was open. */
	statementId: optional(
		pipe(string(), minLength(1), maxLength(CONTEXT_LONG_MAX), regex(DOCUMENT_ID_PATTERN)),
	),
	/** The name the user goes by on this screen (a student's class name). */
	screenUserName: longText,
	userAgent: longText,
	viewport: shortText,
	language: shortText,
	appVersion: shortText,
});
export type AppFeedbackContext = InferOutput<typeof AppFeedbackContextSchema>;

/**
 * What the client sends. There is no uid field: identity comes from the verified
 * token only. `phoneNeedsFirstName` is checked beside this schema, on both sides.
 */
export const AppFeedbackRequestSchema = object({
	app: AppFeedbackAppSchema,
	message: pipe(
		string(),
		trim(),
		minLength(APP_FEEDBACK_MESSAGE_MIN),
		maxLength(APP_FEEDBACK_MESSAGE_MAX),
	),
	firstName: optional(pipe(string(), trim(), minLength(1), maxLength(APP_FEEDBACK_NAME_MAX))),
	email: optional(pipe(string(), trim(), maxLength(APP_FEEDBACK_EMAIL_MAX), email())),
	phone: optional(pipe(string(), trim(), regex(PHONE_PATTERN))),
	context: optional(AppFeedbackContextSchema),
});
export type AppFeedbackRequest = InferOutput<typeof AppFeedbackRequestSchema>;

/** What the server adds about the open lesson, read from Firestore rather than trusted from the client. */
export const AppFeedbackLessonSchema = object({
	title: string(),
	className: optional(string()),
	lessonName: optional(string()),
	step: optional(string()),
	status: optional(string()),
	role: picklist(['teacher', 'student', 'visitor']),
	teacherName: optional(string()),
	tableNumber: optional(number()),
});
export type AppFeedbackLesson = InferOutput<typeof AppFeedbackLessonSchema>;

/** The stored document (`appFeedback/{feedbackId}`). */
export const AppFeedbackSchema = object({
	feedbackId: string(),
	app: AppFeedbackAppSchema,
	message: string(),
	firstName: optional(string()),
	email: optional(string()),
	phone: optional(string()),
	uid: string(),
	isAnonymous: boolean(),
	accountName: optional(string()),
	accountEmail: optional(string()),
	context: AppFeedbackContextSchema,
	lesson: optional(AppFeedbackLessonSchema),
	createdAt: number(),
	emailed: boolean(),
	emailedAt: optional(number()),
});
export type AppFeedback = InferOutput<typeof AppFeedbackSchema>;

export interface AppFeedbackResponse {
	feedbackId: string;
	/** False: stored, but the email did not go out. Find these with `emailed == false`. */
	emailed: boolean;
}
