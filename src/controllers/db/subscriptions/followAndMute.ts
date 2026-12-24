import { deleteField, UpdateData } from 'firebase/firestore';
import {
	Creator,
	NotificationFrequency,
	QuestionNotifyLevel,
	Statement,
	StatementSubscription,
} from '@freedi/shared-types';
import { notificationService } from '@/services/notificationService';
import { getCurrentTimestamp } from '@/utils/firebaseUtils';
import { logError } from '@/utils/errorHandling';
import { enableChannelsFor, saveOnOwnSubscription } from './ownSubscription';

/** IA: docs/ia/main-follow-and-mute.md. The level decides what, the channel decides how. */
export type NotifyChannel = 'getInAppNotification' | 'getPushNotification' | 'getEmailNotification';

type OwnRecord = StatementSubscription | null;

const isSilenced = (record: OwnRecord): boolean =>
	record?.notificationFrequency === NotificationFrequency.NONE;

/** Leaving silence goes back to the general "how often"; a daily or weekly choice is kept. */
function soundAgain(record: OwnRecord): UpdateData<StatementSubscription> {
	return isSilenced(record) ? { notificationFrequency: deleteField() } : {};
}

function levelFields(
	level: QuestionNotifyLevel,
	record: OwnRecord,
): UpdateData<StatementSubscription> {
	switch (level) {
		case QuestionNotifyLevel.everything:
			return { notifyOnAllReplies: true, ...soundAgain(record) };
		case QuestionNotifyLevel.normal:
			return { notifyOnAllReplies: deleteField(), ...soundAgain(record) };
		case QuestionNotifyLevel.quiet:
			return {
				notifyOnAllReplies: deleteField(),
				notificationFrequency: NotificationFrequency.NONE,
			};
	}
}

/** Saves the level at once. Choosing one also answers the first-answer prompt. */
export async function setQuestionNotifyLevel(
	question: Statement,
	creator: Creator,
	level: QuestionNotifyLevel,
	record: OwnRecord,
): Promise<void> {
	try {
		await saveOnOwnSubscription(question, creator, {
			...levelFields(level, record),
			notifyNotChosen: deleteField(),
			notifyPromptClosedAt: getCurrentTimestamp(),
		});
		if (level !== QuestionNotifyLevel.quiet) await enableChannelsFor(question, creator);
	} catch (error) {
		logError(error, {
			operation: 'subscriptions.followAndMute.setQuestionNotifyLevel',
			userId: creator.uid,
			statementId: question.statementId,
			metadata: { level },
		});
		throw error;
	}
}

export async function followAnswer(
	answer: Statement,
	creator: Creator,
	record: OwnRecord,
): Promise<void> {
	try {
		await saveOnOwnSubscription(answer, creator, soundAgain(record));
		await enableChannelsFor(answer, creator);
	} catch (error) {
		logError(error, {
			operation: 'subscriptions.followAndMute.followAnswer',
			userId: creator.uid,
			statementId: answer.statementId,
		});
		throw error;
	}
}

export async function muteAnswer(answer: Statement, creator: Creator): Promise<void> {
	try {
		await saveOnOwnSubscription(answer, creator, {
			notificationFrequency: NotificationFrequency.NONE,
		});
	} catch (error) {
		logError(error, {
			operation: 'subscriptions.followAndMute.muteAnswer',
			userId: creator.uid,
			statementId: answer.statementId,
		});
		throw error;
	}
}

/** Saves one channel. Email needs an address to send to, stored only when it is turned on. */
export async function setNotifyChannel(
	statement: Statement,
	creator: Creator,
	channel: NotifyChannel,
	on: boolean,
): Promise<void> {
	const { statementId } = statement;
	try {
		const addressFields: UpdateData<StatementSubscription> =
			channel === 'getEmailNotification' && on && creator.email
				? { 'user.email': creator.email }
				: {};
		await saveOnOwnSubscription(statement, creator, { [channel]: on, ...addressFields });
		if (channel === 'getPushNotification' && on) {
			await notificationService.registerForStatementNotifications(creator.uid, null, statementId);
		}
	} catch (error) {
		logError(error, {
			operation: 'subscriptions.followAndMute.setNotifyChannel',
			userId: creator.uid,
			statementId,
			metadata: { channel, on },
		});
		throw error;
	}
}
