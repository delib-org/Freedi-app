import { deleteField, getDoc } from 'firebase/firestore';
import {
	Creator,
	QuestionNotifyLevel,
	questionNotifyLevelOf,
	Statement,
	StatementSubscription,
} from '@freedi/shared-types';
import { getStatementSubscriptionId } from '@/controllers/general/helpers';
import { createSubscriptionRef, getCurrentTimestamp } from '@/utils/firebaseUtils';
import { logError } from '@/utils/errorHandling';
import { notificationService } from '@/services/notificationService';
import { enableChannelsFor, saveOnOwnSubscription } from './ownSubscription';

/**
 * The two things a person can hear about on a question they answered
 * (Trello 6sHeWQgD). They live on the person's QUESTION subscription, apart
 * from the three channel booleans (how to hear it). `false` vetoes the event on
 * every channel on the server; true or absent means no veto.
 */

/** What the prompt starts with: replies are one's own words, new answers can be dozens. */
export const ANSWER_NOTIFY_DEFAULTS = { replies: true, newAnswers: false } as const;

export type AnswerNotifyKey = 'notifyOnReplies' | 'notifyOnNewAnswers';

export interface AnswerNotifyState {
	/** The prompt was answered or closed on this question (the marker exists). */
	asked: boolean;
	/** Absent until the person answers the prompt or changes it in settings. */
	replies?: boolean;
	newAnswers?: boolean;
}

export interface SaveAnswerNotifyChoicesInput {
	question: Statement;
	/** The answer just published; its subscription carries the replies channel. */
	answer: Statement;
	creator: Creator;
	replies: boolean;
	newAnswers: boolean;
	/** True on a device where the browser dialog cannot appear (iOS, not installed). */
	skipPermission?: boolean;
}

export interface SaveAnswerNotifyChoicesResult {
	/** The person ticked something, the browser asked, and the answer was no. */
	permissionRefused: boolean;
}

/** Read the person's choices and marker; a missing subscription means "not asked". */
export async function readAnswerNotifyState(
	questionId: string,
	userId: string,
): Promise<AnswerNotifyState> {
	const subId = getStatementSubscriptionId(questionId, userId);
	if (!subId) return { asked: false };

	const snap = await getDoc(createSubscriptionRef(subId));
	if (!snap.exists()) return { asked: false };

	const data = snap.data() as StatementSubscription;

	return {
		// Quiet chosen in My subscriptions leaves no marker, and is an answer too.
		asked:
			typeof data.notifyPromptClosedAt === 'number' ||
			questionNotifyLevelOf(data) === QuestionNotifyLevel.quiet,
		replies: data.notifyOnReplies,
		newAnswers: data.notifyOnNewAnswers,
	};
}

/**
 * "Not now", close, Esc, backdrop: the marker, and no choices on a record that
 * was there. Without one, the marker creates it, marked as not chosen.
 */
export async function markAnswerPromptClosed(question: Statement, creator: Creator): Promise<void> {
	const subId = getStatementSubscriptionId(question.statementId, creator.uid);
	const hasRecord = !!subId && (await getDoc(createSubscriptionRef(subId))).exists();
	await saveOnOwnSubscription(question, creator, {
		...(hasRecord ? {} : { notifyNotChosen: true }),
		notifyPromptClosedAt: getCurrentTimestamp(),
	});
}

/**
 * Save the prompt. When something is ticked and the browser has not been asked
 * yet, the permission dialog is requested FIRST and synchronously, so it fires
 * from the Save click itself (browsers drop it after an awaited write). Nothing
 * is requested on "no ticks".
 */
export async function saveAnswerNotifyChoices({
	question,
	answer,
	creator,
	replies,
	newAnswers,
	skipPermission = false,
}: SaveAnswerNotifyChoicesInput): Promise<SaveAnswerNotifyChoicesResult> {
	const wantsSomething = replies || newAnswers;
	const shouldAskBrowser =
		wantsSomething &&
		!skipPermission &&
		notificationService.isSupported() &&
		notificationService.safeGetPermission() === 'default';
	const permissionAnswer = shouldAskBrowser ? notificationService.requestPermission() : null;

	try {
		await saveOnOwnSubscription(question, creator, {
			notifyOnReplies: replies,
			notifyOnNewAnswers: newAnswers,
			notifyNotChosen: deleteField(),
			notifyPromptClosedAt: getCurrentTimestamp(),
		});

		const granted = permissionAnswer ? await permissionAnswer : false;
		const permissionRefused = permissionAnswer !== null && !granted;
		if (
			notificationService.safeGetPermission() === 'granted' &&
			!notificationService.isInitialized()
		) {
			await notificationService.initialize(creator.uid);
		}
		if (replies) await enableChannelsFor(answer, creator);
		if (newAnswers) await enableChannelsFor(question, creator);

		return { permissionRefused };
	} catch (error) {
		logError(error, {
			operation: 'subscriptions.answerNotifyChoices.saveAnswerNotifyChoices',
			userId: creator.uid,
			statementId: question.statementId,
			metadata: { answerId: answer.statementId, replies, newAnswers },
		});
		throw error;
	}
}

/** Settings panel: one toggle, saved at once. Also sets the marker. */
export async function setAnswerNotifyChoice(
	question: Statement,
	creator: Creator,
	key: AnswerNotifyKey,
	value: boolean,
): Promise<void> {
	try {
		await saveOnOwnSubscription(question, creator, {
			[key]: value,
			notifyNotChosen: deleteField(),
			notifyPromptClosedAt: getCurrentTimestamp(),
		});
		if (value && key === 'notifyOnNewAnswers') await enableChannelsFor(question, creator);
	} catch (error) {
		logError(error, {
			operation: 'subscriptions.answerNotifyChoices.setAnswerNotifyChoice',
			userId: creator.uid,
			statementId: question.statementId,
			metadata: { key, value },
		});
		throw error;
	}
}
