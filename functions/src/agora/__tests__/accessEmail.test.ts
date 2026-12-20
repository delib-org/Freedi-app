import { describe, it, expect, jest, beforeEach } from '@jest/globals';
import type { AgoraAccessRequest } from '@freedi/shared-types';

interface SentMail {
	to: string;
	subject: string;
	text: string;
}
const sendMail = jest.fn(async (_mail: SentMail) => undefined);

jest.mock('../../utils/emailTransporter', () => ({
	getEmailTransporter: async () => ({ sendMail }),
}));
jest.mock('../../organizations/orgAuth', () => ({
	getStudioBaseUrl: () => 'https://studio.example',
}));
jest.mock('../accessRequests', () => ({
	applicantInfo: async () => new Map([['u1', { email: 'dana@school.org' }]]),
}));

import { sendDecisionEmail, sendNewRequestEmails } from '../accessEmail';

function requestOf(over: Partial<AgoraAccessRequest> = {}): AgoraAccessRequest {
	return {
		requestId: 'r1',
		uid: 'u1',
		role: 'teacher',
		fullName: 'Dana',
		schoolId: 's1',
		source: 'link',
		status: 'approved',
		createdAt: 1,
		lastUpdate: 1,
		...over,
	};
}

describe('sendDecisionEmail', () => {
	beforeEach(() => {
		sendMail.mockClear();
	});

	it('sends an approved teacher to Class', async () => {
		expect(await sendDecisionEmail(requestOf(), 'approved')).toBe(true);
		const mail = sendMail.mock.calls[0][0];
		expect(mail.text).toContain('https://class.wizcol.com/t');
		expect(`${mail.subject}${mail.text}`).not.toMatch(/agora|אגורה/i);
	});

	it("sends a declined teacher back to their school's form in Class", async () => {
		await sendDecisionEmail(requestOf(), 'declined', 'wrong school');
		const { text } = sendMail.mock.calls[0][0];
		expect(text).toContain('https://class.wizcol.com/teach/request?school=s1');
		expect(text).toContain('wrong school');
	});

	it('keeps coordinators in Studio', async () => {
		await sendDecisionEmail(requestOf({ role: 'supervisor' }), 'declined');
		expect(sendMail.mock.calls[0][0].text).toContain('https://studio.example/agora');
	});
});

describe('sendNewRequestEmails', () => {
	beforeEach(() => {
		sendMail.mockClear();
	});

	it("links a coordinator to the coordinator's request page", async () => {
		expect(await sendNewRequestEmails(requestOf(), 'School 1', ['u1'])).toBe(1);
		expect(sendMail.mock.calls[0][0].text).toContain('https://studio.example/agora/requests/r1');
	});

	it("links an admin to the admin's request page", async () => {
		await sendNewRequestEmails(requestOf(), 'School 1', ['u1'], '/admin/agora');
		expect(sendMail.mock.calls[0][0].text).toContain(
			'https://studio.example/admin/agora/requests/r1',
		);
	});
});
