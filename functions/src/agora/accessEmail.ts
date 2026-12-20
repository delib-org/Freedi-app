import { logger } from 'firebase-functions/v1';
import { AgoraAccessRequest } from '@freedi/shared-types';
import { getEmailTransporter } from '../utils/emailTransporter';
import { getStudioBaseUrl } from '../organizations/orgAuth';
import { applicantInfo } from './accessRequests';
import { classAccessRequestUrl, classTeacherHomeUrl } from './classAppUrl';

/**
 * Access-request emails, through the repo's one mail path
 * (`utils/emailTransporter.ts`). Best effort: never throws, a skipped or
 * failed email leaves the decision standing (the Agora banner and the Studio
 * list show the same state). Hebrew first, then English, in one message —
 * the request carries no language, and the audience is Israeli schools.
 *
 * Every applicant-typed string is HTML-escaped, and none goes into a subject.
 */

export function escapeHtml(text: string): string {
	return text
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;')
		.replace(/'/g, '&#39;');
}

interface Mail {
	to: string;
	subject: string;
	he: string[];
	en: string[];
	link: { url: string; he: string; en: string };
}

function render(mail: Mail): { html: string; text: string } {
	const block = (lines: string[], dir: 'rtl' | 'ltr', label: string): string =>
		`<div dir="${dir}" style="font-family:Arial,sans-serif;line-height:1.5">${lines
			.map((line) => `<p>${escapeHtml(line)}</p>`)
			.join('')}<p><a href="${escapeHtml(mail.link.url)}">${escapeHtml(label)}</a></p></div>`;
	const html = `${block(mail.he, 'rtl', mail.link.he)}<hr/>${block(mail.en, 'ltr', mail.link.en)}`;
	const text = [
		...mail.he,
		`${mail.link.he}: ${mail.link.url}`,
		'',
		...mail.en,
		`${mail.link.en}: ${mail.link.url}`,
	].join('\n');

	return { html, text };
}

async function send(mail: Mail, context: Record<string, string>): Promise<boolean> {
	try {
		const transporter = await getEmailTransporter();
		if (!transporter) {
			logger.warn('[agoraAccessEmail] No transporter — skipping', context);

			return false;
		}
		const { html, text } = render(mail);
		await transporter.sendMail({
			from: process.env.EMAIL_USER,
			to: mail.to,
			subject: mail.subject,
			html,
			text,
		});
		logger.info('[agoraAccessEmail] Sent', context);

		return true;
	} catch (error) {
		logger.error('[agoraAccessEmail] Failed', {
			...context,
			error: error instanceof Error ? error.message : String(error),
		});

		return false;
	}
}

const ROLE_HE: Record<AgoraAccessRequest['role'], string> = {
	teacher: 'מורה',
	supervisor: 'רכז/ת',
};
const ROLE_EN: Record<AgoraAccessRequest['role'], string> = {
	teacher: 'teacher',
	supervisor: 'regional coordinator',
};

/** To the applicant: approved, or declined (with the reason when one was given) */
export async function sendDecisionEmail(
	request: AgoraAccessRequest,
	decision: 'approved' | 'declined',
	reason?: string,
): Promise<boolean> {
	const person = (await applicantInfo([request.uid])).get(request.uid);
	if (!person?.email) return false;
	const context = { requestId: request.requestId, decision };

	if (decision === 'approved') {
		return send(
			{
				to: person.email,
				subject: 'אושרה הגישה שלך ל־WizCol Class · Your WizCol Class access was approved',
				he: [
					`שלום ${request.fullName},`,
					`בקשתך לגישה כ${ROLE_HE[request.role]} ב־WizCol Class אושרה.`,
				],
				en: [
					`Hello ${request.fullName},`,
					`Your request for ${ROLE_EN[request.role]} access to WizCol Class was approved.`,
				],
				link:
					request.role === 'supervisor'
						? {
								url: `${getStudioBaseUrl()}/agora`,
								he: 'כיתות האגורה שלי',
								en: 'My Agora classrooms',
							}
						: {
								url: classTeacherHomeUrl(),
								he: 'לכניסה ל־WizCol Class',
								en: 'Open WizCol Class',
							},
			},
			context,
		);
	}

	return send(
		{
			to: person.email,
			subject: 'בקשת הגישה שלך ל־WizCol Class · Your WizCol Class access request',
			he: [
				`שלום ${request.fullName},`,
				`בקשתך לגישה כ${ROLE_HE[request.role]} ב־WizCol Class לא אושרה.`,
				...(reason ? [`הסיבה: ${reason}`] : []),
				'אפשר להגיש בקשה חדשה בכל עת.',
			],
			en: [
				`Hello ${request.fullName},`,
				`Your request for ${ROLE_EN[request.role]} access to WizCol Class was declined.`,
				...(reason ? [`Reason: ${reason}`] : []),
				'You may apply again at any time.',
			],
			link:
				request.role === 'supervisor'
					? {
							url: `${getStudioBaseUrl()}/agora`,
							he: 'ל־WizCol Studio',
							en: 'Open WizCol Studio',
						}
					: {
							url: classAccessRequestUrl(request.schoolId),
							he: 'לבקשה חדשה',
							en: 'New request',
						},
		},
		context,
	);
}

/**
 * To each person who may decide it: a new teacher request waits for them.
 * `studioBase` is their own door in Studio (coordinators and admins differ).
 */
export async function sendNewRequestEmails(
	request: AgoraAccessRequest,
	schoolName: string,
	approverUids: readonly string[],
	studioBase: '/agora' | '/admin/agora' = '/agora',
): Promise<number> {
	if (approverUids.length === 0) return 0;
	const people = await applicantInfo(approverUids);
	const url = `${getStudioBaseUrl()}${studioBase}/requests/${encodeURIComponent(request.requestId)}`;
	let sent = 0;
	for (const uid of approverUids) {
		const email = people.get(uid)?.email;
		if (!email) continue;
		const ok = await send(
			{
				to: email,
				subject: 'בקשת גישה חדשה ב־WizCol Class · New WizCol Class access request',
				he: [`${request.fullName} מבקש/ת גישה כמורה בבית הספר ${schoolName}.`],
				en: [`${request.fullName} asks for teacher access at ${schoolName}.`],
				link: { url, he: 'לבקשה', en: 'Open the request' },
			},
			{ requestId: request.requestId, approverUid: uid },
		);
		if (ok) sent++;
	}

	return sent;
}
