/**
 * What a person hears about a question, and whether they muted one answer.
 * Both are read from their own subscription record, by the app (to show it) and
 * by the server (to act on it). IA: docs/ia/main-follow-and-mute.md.
 */
import { NotificationFrequency } from '../engagement/NotificationFrequency';
import type { StatementSubscription } from './StatementSubscription';

export enum QuestionNotifyLevel {
	everything = 'everything',
	normal = 'normal',
	quiet = 'quiet',
}

type LevelFields = Partial<
	Pick<StatementSubscription, 'notifyOnAllReplies' | 'notificationFrequency'>
>;

type ChannelFields = Partial<
	Pick<
		StatementSubscription,
		| 'notificationFrequency'
		| 'getInAppNotification'
		| 'getPushNotification'
		| 'getEmailNotification'
	>
>;

/** The level on a question record. No record means the person has not chosen: undefined. */
export function questionNotifyLevelOf(
	record: LevelFields | null | undefined,
): QuestionNotifyLevel | undefined {
	if (!record) return undefined;
	if (record.notificationFrequency === NotificationFrequency.NONE) return QuestionNotifyLevel.quiet;

	return record.notifyOnAllReplies === true
		? QuestionNotifyLevel.everything
		: QuestionNotifyLevel.normal;
}

/** Muted by choice, or with every channel switched off in the old answer panel. */
export function isAnswerMuted(record: ChannelFields | null | undefined): boolean {
	if (!record) return false;
	if (record.notificationFrequency === NotificationFrequency.NONE) return true;

	return (
		record.getInAppNotification === false &&
		record.getPushNotification !== true &&
		record.getEmailNotification !== true
	);
}
