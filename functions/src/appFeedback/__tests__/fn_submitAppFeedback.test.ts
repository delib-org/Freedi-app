import { Collections, type AppFeedback, type AppFeedbackResponse } from '@freedi/shared-types';
import type { CallableRequest } from 'firebase-functions/v2/https';
import { asHandler, expectHttpsError, fakeDbFrom } from '../../organizations/__tests__/testUtils';

jest.mock('firebase-functions/v2/https', () => ({
	onCall: (_opts: unknown, handler: unknown) => handler,
	HttpsError: class HttpsError extends Error {
		code: string;
		constructor(code: string, message: string) {
			super(message);
			this.code = code;
		}
	},
}));
jest.mock('../../db', () => {
	const { createFakeDb } = jest.requireActual('../../organizations/__tests__/fakeFirestore');

	return { db: createFakeDb() };
});
jest.mock('../../utils/rateLimit', () => ({ enforceCallableRateLimit: jest.fn() }));
jest.mock('../appFeedbackEmail', () => ({ sendAppFeedbackEmail: jest.fn() }));

import * as dbModule from '../../db';
import { enforceCallableRateLimit } from '../../utils/rateLimit';
import { sendAppFeedbackEmail } from '../appFeedbackEmail';
import { submitAppFeedback } from '../fn_submitAppFeedback';

const db = fakeDbFrom(dbModule);
const mockSend = jest.mocked(sendAppFeedbackEmail);
const mockLimit = jest.mocked(enforceCallableRateLimit);
const submit = asHandler<unknown, AppFeedbackResponse>(submitAppFeedback);

const UID = 'student-1';
const LESSON = 'lesson-1';
const letter = { app: 'class', message: '  הכפתור לא עובד  ' };

function request(data: unknown, signedIn = true): CallableRequest<unknown> {
	const token = { firebase: { sign_in_provider: 'anonymous' } };

	return {
		data,
		auth: signedIn ? { uid: UID, token } : undefined,
		rawRequest: { headers: {} },
	} as unknown as CallableRequest<unknown>;
}

function stored(): AppFeedback[] {
	return [...(db.store.get(Collections.appFeedback)?.values() ?? [])] as unknown as AppFeedback[];
}

describe('submitAppFeedback', () => {
	beforeEach(() => {
		db.store.clear();
		jest.clearAllMocks();
		mockSend.mockResolvedValue(true);
	});

	it('refuses a caller who is not signed in', async () => {
		await expectHttpsError(submit(request(letter, false)), 'unauthenticated');
	});

	it('stores the trimmed words under the verified uid and marks them emailed', async () => {
		const result = await submit(request({ ...letter, uid: 'someone-else' }));

		expect(result.emailed).toBe(true);
		expect(stored()).toEqual([
			expect.objectContaining({
				message: 'הכפתור לא עובד',
				uid: UID,
				isAnonymous: true,
				emailed: true,
			}),
		]);
	});

	it('refuses a phone with no first name, naming the field, and spends no budget', async () => {
		await expect(submit(request({ ...letter, phone: '0501234567' }))).rejects.toMatchObject({
			code: 'invalid-argument',
			message: 'firstName',
		});
		expect(mockLimit).not.toHaveBeenCalled();
		expect(stored()).toEqual([]);
	});

	it('adds the lesson from Firestore', async () => {
		db.store.set(
			Collections.statements,
			new Map([
				[
					LESSON,
					{
						statementId: LESSON,
						statement: 'טלפונים',
						creatorId: 'teacher-1',
						statementSettings: {
							lessonPlan: { steps: ['waiting', 'vote'], stepIndex: 1, status: 'live' },
							classLesson: { planId: 'p', gameId: 'g', className: 'ח2' },
						},
					},
				],
			]),
		);
		await submit(request({ ...letter, context: { statementId: LESSON } }));

		expect(stored()[0].lesson).toEqual(
			expect.objectContaining({ title: 'טלפונים', className: 'ח2', step: 'vote', role: 'visitor' }),
		);
	});

	it('keeps the feedback when the email fails', async () => {
		mockSend.mockResolvedValue(false);

		expect((await submit(request(letter))).emailed).toBe(false);
		expect(stored()[0].emailed).toBe(false);
	});
});
