/**
 * What a person hears about a question, and whether they muted one answer.
 * Both are read from their own subscription record, by the app (to show it) and
 * by the server (to act on it). IA: docs/ia/main-follow-and-mute.md.
 */
import { NotificationFrequency } from '../engagement/NotificationFrequency';
import { Role } from '../user/UserSettings';
import type { StatementSubscription } from './StatementSubscription';

export enum QuestionNotifyLevel {
	everything = 'everything',
	normal = 'normal',
	quiet = 'quiet',
}

type LevelFields = Partial<
	Pick<
		StatementSubscription,
		'notifyOnAllReplies' | 'notificationFrequency' | 'notifyNotChosen' | 'role'
	>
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

const HOST_ROLES: readonly Role[] = [Role.admin, Role.creator];

/**
 * The level on a question record; undefined when the person has not chosen one.
 * That is so with no record, and with a record that only says they came in. A
 * host is on Normal from the start, also one who first came in as a visitor.
 */
export function questionNotifyLevelOf(
	record: LevelFields | null | undefined,
): QuestionNotifyLevel | undefined {
	if (!record) return undefined;
	if (record.notificationFrequency === NotificationFrequency.NONE) return QuestionNotifyLevel.quiet;

	if (record.notifyOnAllReplies === true) return QuestionNotifyLevel.everything;

	const isHost = !!record.role && HOST_ROLES.includes(record.role);

	return record.notifyNotChosen === true && !isHost ? undefined : QuestionNotifyLevel.normal;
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
