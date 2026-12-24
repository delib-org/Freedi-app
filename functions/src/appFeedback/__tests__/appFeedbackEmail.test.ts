import { APP_FEEDBACK_RECIPIENT, type AppFeedback } from '@freedi/shared-types';

interface SentMail {
	to: string;
	replyTo?: string;
	subject: string;
	html: string;
	text: string;
}

const sendMail = jest.fn(async (_mail: SentMail): Promise<void> => undefined);
const getEmailTransporter = jest.fn(async (): Promise<unknown> => ({ sendMail }));
jest.mock('../../utils/emailTransporter', () => ({
	getEmailTransporter: () => getEmailTransporter(),
}));
jest.mock('../../utils/errorHandling', () => ({ logError: jest.fn() }));

import { sendAppFeedbackEmail } from '../appFeedbackEmail';

const feedback: AppFeedback = {
	feedbackId: 'f1',
	app: 'class',
	message: 'הכפתור <b>לא</b> עובד',
	firstName: 'דנה',
	phone: '050-1234567',
	email: 'dana@example.com',
	uid: 'u1',
	isAnonymous: true,
	context: {
		screen: 'student.vote',
		path: '/m/lesson-1',
		statementId: 'lesson-1',
		screenUserName: 'דנה כ',
		userAgent: 'Safari',
	},
	lesson: {
		title: 'טלפונים בבית הספר',
		className: 'ח2',
		step: 'vote',
		role: 'student',
		tableNumber: 4,
	},
	createdAt: 1_800_000_000_000,
	emailed: false,
};

describe('sendAppFeedbackEmail', () => {
	beforeEach(() => jest.clearAllMocks());

	it('mails the owner, with the screen, the lesson and the contact details', async () => {
		expect(await sendAppFeedbackEmail(feedback)).toBe(true);

		const mail = sendMail.mock.calls[0][0];
		expect(mail.to).toBe(APP_FEEDBACK_RECIPIENT);
		expect(mail.replyTo).toBe('dana@example.com');
		expect(mail.subject).toContain('תלמיד: הצבעה');
		for (const detail of ['דנה', '050-1234567', 'טלפונים בבית הספר', 'ח2', '4', 'Safari']) {
			expect(mail.text).toContain(detail);
		}
	});

	it('escapes what the sender typed', async () => {
		await sendAppFeedbackEmail(feedback);

		const { html } = sendMail.mock.calls[0][0];
		expect(html).toContain('&lt;b&gt;');
		expect(html).not.toContain('<b>לא');
	});

	it('says so when no contact was left, and sets no reply address', async () => {
		await sendAppFeedbackEmail({
			...feedback,
			firstName: undefined,
			phone: undefined,
			email: undefined,
		});

		const mail = sendMail.mock.calls[0][0];
		expect(mail.replyTo).toBeUndefined();
		expect(mail.text).toContain('לא הושארו פרטים');
	});

	it('answers false, without throwing, when mail is not set up or fails', async () => {
		getEmailTransporter.mockResolvedValueOnce(null);
		expect(await sendAppFeedbackEmail(feedback)).toBe(false);

		sendMail.mockRejectedValueOnce(new Error('smtp'));
		expect(await sendAppFeedbackEmail(feedback)).toBe(false);
	});
});
