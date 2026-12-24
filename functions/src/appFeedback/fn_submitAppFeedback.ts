import { randomUUID } from 'crypto';
import { onCall, HttpsError, type CallableRequest } from 'firebase-functions/v2/https';
import { safeParse } from 'valibot';
import {
	AppFeedbackRequestSchema,
	Collections,
	functionConfig,
	phoneNeedsFirstName,
} from '@freedi/shared-types';
import type { AppFeedback, AppFeedbackRequest, AppFeedbackResponse } from '@freedi/shared-types';
import { RATE_BUDGETS } from '../config/rateBudgets';
import { db } from '../db';
import { logError } from '../utils/errorHandling';
import { enforceCallableRateLimit } from '../utils/rateLimit';
import { sendAppFeedbackEmail } from './appFeedbackEmail';
import { loadFeedbackLesson } from './feedbackLesson';

/**
 * The feedback tab: validate, throttle, store, email. A bad request spends no
 * budget, and the words are stored before the mail is tried, so a mail failure
 * never loses them (`emailed: false` marks it).
 *
 * Nothing the sender typed goes to Cloud Logging: it may be a child's words or phone.
 */

type Auth = NonNullable<CallableRequest<unknown>['auth']>;

/** Refuses with the name of the bad field; the client has its own words for each. */
function parseRequest(data: unknown): AppFeedbackRequest {
	const parsed = safeParse(AppFeedbackRequestSchema, data);
	if (!parsed.success) {
		const field = parsed.issues[0].path?.map((entry) => String(entry.key)).join('.');
		throw new HttpsError('invalid-argument', field ?? 'message');
	}
	if (phoneNeedsFirstName(parsed.output)) throw new HttpsError('invalid-argument', 'firstName');

	return parsed.output;
}

/** Who sent it, from the verified token only. */
function senderOf(
	auth: Auth,
): Pick<AppFeedback, 'uid' | 'isAnonymous' | 'accountName' | 'accountEmail'> {
	const { name, email, firebase } = auth.token;

	return {
		uid: auth.uid,
		isAnonymous: firebase?.sign_in_provider === 'anonymous',
		...(typeof name === 'string' && name ? { accountName: name } : {}),
		...(email ? { accountEmail: email } : {}),
	};
}

async function store(feedback: AppFeedback): Promise<void> {
	try {
		await db.collection(Collections.appFeedback).doc(feedback.feedbackId).set(feedback);
	} catch (error) {
		logError(error, {
			operation: 'appFeedback.store',
			userId: feedback.uid,
			metadata: { feedbackId: feedback.feedbackId },
		});
		throw new HttpsError('internal', 'Failed to save feedback');
	}
}

/** Bookkeeping only: feedback that arrived is not reported as failed over this. */
async function markEmailed(feedback: AppFeedback): Promise<void> {
	try {
		await db
			.collection(Collections.appFeedback)
			.doc(feedback.feedbackId)
			.update({ emailed: true, emailedAt: Date.now() });
	} catch (error) {
		logError(error, {
			operation: 'appFeedback.markEmailed',
			userId: feedback.uid,
			metadata: { feedbackId: feedback.feedbackId },
		});
	}
}

export const submitAppFeedback = onCall(
	{ region: functionConfig.region },
	async (request: CallableRequest<unknown>): Promise<AppFeedbackResponse> => {
		if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in first');
		const sender = senderOf(request.auth);
		const { context = {}, ...letter } = parseRequest(request.data);
		await enforceCallableRateLimit(request, RATE_BUDGETS.submitAppFeedback, sender.uid);

		const lesson = await loadFeedbackLesson(db, context.statementId, sender.uid);
		const feedback: AppFeedback = {
			feedbackId: randomUUID(),
			...letter,
			...sender,
			context,
			...(lesson ? { lesson } : {}),
			createdAt: Date.now(),
			emailed: false,
		};
		await store(feedback);

		const emailed = await sendAppFeedbackEmail(feedback);
		if (emailed) await markEmailed(feedback);

		return { feedbackId: feedback.feedbackId, emailed };
	},
);
