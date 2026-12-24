import { logger } from 'firebase-functions/v1';
import { APP_FEEDBACK_RECIPIENT } from '@freedi/shared-types';
import type { AppFeedback, AppFeedbackApp } from '@freedi/shared-types';
import { getEmailTransporter } from '../utils/emailTransporter';
import { logError } from '../utils/errorHandling';
import { escapeHtml } from '../utils/htmlEscape';
import { screenNameOf, stepNameOf } from './screenNames';

/**
 * The feedback as it lands in the inbox. Never throws: the feedback is already
 * stored, so a mail failure is ours to find (`emailed == false`), not the sender's.
 */

const SUBJECT_SNIPPET_MAX = 60;
const TIME_ZONE = 'Asia/Jerusalem';
const UNKNOWN = '—';

/** Latin names, so a mail filter has a literal to match in a Hebrew subject. */
const APP_NAMES: Record<AppFeedbackApp, string> = { class: 'Class' };

const ROLE_NAMES = { teacher: 'מורה', student: 'תלמיד/ה', visitor: 'לא חבר/ה בשיעור' } as const;
const STATUS_NAMES: Readonly<Record<string, string>> = {
	live: 'פעיל',
	open: 'פתוח לתלמידים',
	paused: 'מושהה',
	ended: 'הסתיים',
};

interface Detail {
	label: string;
	value: string;
}

function buildSubject({ app, message, context }: AppFeedback): string {
	const flat = message.replace(/\s+/g, ' ');
	const snippet =
		flat.length > SUBJECT_SNIPPET_MAX ? `${flat.slice(0, SUBJECT_SNIPPET_MAX)}…` : flat;

	const screen = context.screen ? screenNameOf(context.screen) : 'משוב';

	return `[${APP_NAMES[app]}] ${screen} · ${snippet}`;
}

function joined(...parts: (string | undefined)[]): string | undefined {
	return parts.filter(Boolean).join(' · ') || undefined;
}

function contactDetails({ firstName, phone, email }: AppFeedback): Detail[] {
	return present([
		['שם פרטי', firstName],
		['טלפון', phone],
		['אימייל', email],
	]);
}

function lessonDetails({ lesson, context }: AppFeedback): [string, string | undefined][] {
	if (!lesson) return [['מזהה שיעור', context.statementId]];

	return [
		['תפקיד', ROLE_NAMES[lesson.role]],
		['שיעור', joined(lesson.lessonName, lesson.title)],
		['כיתה', lesson.className],
		['שלב בשיעור', lesson.step && stepNameOf(lesson.step)],
		['מצב השיעור', lesson.status && (STATUS_NAMES[lesson.status] ?? lesson.status)],
		['שולחן', lesson.tableNumber?.toString()],
		['מורה', lesson.teacherName],
		['מזהה שיעור', context.statementId],
	];
}

function technicalDetails(feedback: AppFeedback): Detail[] {
	const { context } = feedback;

	return present([
		['מסך', joined(context.screen && screenNameOf(context.screen), context.screen, context.path)],
		...lessonDetails(feedback),
		['שם במסך', context.screenUserName],
		['חשבון', accountOf(feedback)],
		['מכשיר', joined(context.viewport, context.language, context.userAgent)],
		['גרסה', context.appVersion],
		['זמן', new Date(feedback.createdAt).toLocaleString('he-IL', { timeZone: TIME_ZONE })],
		['מזהה משוב', feedback.feedbackId],
	]);
}

function accountOf({ isAnonymous, accountName, accountEmail, uid }: AppFeedback): string {
	return joined(isAnonymous ? 'ללא חשבון' : 'מחובר/ת', accountName, accountEmail, uid) ?? UNKNOWN;
}

function present(rows: [string, string | undefined][]): Detail[] {
	return rows.flatMap(([label, value]) => (value ? [{ label, value }] : []));
}

function tableOf(details: Detail[]): string {
	const rows = details
		.map(
			({ label, value }) =>
				`<tr><td style="padding:4px 0 4px 12px;color:#555;white-space:nowrap;vertical-align:top;">${escapeHtml(label)}</td><td style="padding:4px 0;"><bdi>${escapeHtml(value)}</bdi></td></tr>`,
		)
		.join('');

	return `<table style="border-collapse:collapse;font-size:14px;">${rows}</table>`;
}

const NO_CONTACT = 'לא הושארו פרטים ליצירת קשר.';

function buildHtml(feedback: AppFeedback): string {
	const contact = contactDetails(feedback);

	return `<!DOCTYPE html>
<html lang="he" dir="rtl">
<body style="font-family:Arial,Helvetica,sans-serif;max-width:640px;margin:0 auto;padding:20px;color:#222;">
	<h2 style="margin:0 0 12px;">משוב מ־${APP_NAMES[feedback.app]}</h2>
	<div dir="auto" style="background:#f5f5f5;padding:14px 16px;margin:0 0 20px;font-size:16px;white-space:pre-wrap;">${escapeHtml(feedback.message)}</div>
	<h3 style="margin:0 0 6px;font-size:15px;">יצירת קשר</h3>
	${contact.length > 0 ? tableOf(contact) : `<p style="margin:0;">${NO_CONTACT}</p>`}
	<h3 style="margin:20px 0 6px;font-size:15px;">פרטים</h3>
	${tableOf(technicalDetails(feedback))}
</body>
</html>`;
}

function buildText(feedback: AppFeedback): string {
	const lines = (details: Detail[]): string =>
		details.map(({ label, value }) => `${label}: ${value}`).join('\n');

	return [
		`משוב מ־${APP_NAMES[feedback.app]}`,
		feedback.message,
		lines(contactDetails(feedback)) || NO_CONTACT,
		lines(technicalDetails(feedback)),
	].join('\n\n');
}

/** Resolves true when the mail was handed over. */
export async function sendAppFeedbackEmail(feedback: AppFeedback): Promise<boolean> {
	try {
		const transporter = await getEmailTransporter();
		if (!transporter) return false;
		await transporter.sendMail({
			// Always our own account: the sender's address here would be spoofing.
			from: process.env.EMAIL_USER,
			to: APP_FEEDBACK_RECIPIENT,
			...(feedback.email ? { replyTo: feedback.email } : {}),
			subject: buildSubject(feedback),
			html: buildHtml(feedback),
			text: buildText(feedback),
		});
		logger.info('[appFeedback] Emailed', { feedbackId: feedback.feedbackId });

		return true;
	} catch (error) {
		logError(error, {
			operation: 'appFeedback.sendAppFeedbackEmail',
			userId: feedback.uid,
			metadata: { feedbackId: feedback.feedbackId },
		});

		return false;
	}
}
