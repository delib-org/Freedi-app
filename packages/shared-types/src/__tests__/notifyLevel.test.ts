import { Role } from '../models/user/UserSettings';
import { NotificationFrequency } from '../models/engagement/NotificationFrequency';
import {
	isAnswerMuted,
	QuestionNotifyLevel,
	questionNotifyLevelOf,
} from '../models/statement/notifyLevel';

const { NONE, DAILY } = NotificationFrequency;

describe('questionNotifyLevelOf', () => {
	it('is undefined with no record: nothing was chosen', () => {
		expect(questionNotifyLevelOf(null)).toBeUndefined();
		expect(questionNotifyLevelOf(undefined)).toBeUndefined();
	});

	it('is undefined for someone who only came in, until they choose; a host is on Normal', () => {
		const cameIn = { notifyNotChosen: true, role: Role.member };
		expect(questionNotifyLevelOf(cameIn)).toBeUndefined();
		expect(questionNotifyLevelOf({ ...cameIn, notifyOnAllReplies: true })).toBe(
			QuestionNotifyLevel.everything,
		);
		expect(questionNotifyLevelOf({ ...cameIn, notificationFrequency: NONE })).toBe(
			QuestionNotifyLevel.quiet,
		);
		expect(questionNotifyLevelOf({ ...cameIn, role: Role.admin })).toBe(QuestionNotifyLevel.normal);
	});

	it('reads Quiet before Everything, and anything else as Normal', () => {
		expect(questionNotifyLevelOf({ notificationFrequency: NONE, notifyOnAllReplies: true })).toBe(
			QuestionNotifyLevel.quiet,
		);
		expect(questionNotifyLevelOf({ notifyOnAllReplies: true })).toBe(
			QuestionNotifyLevel.everything,
		);
		expect(questionNotifyLevelOf({ notificationFrequency: DAILY })).toBe(
			QuestionNotifyLevel.normal,
		);
		expect(questionNotifyLevelOf({})).toBe(QuestionNotifyLevel.normal);
	});
});

describe('isAnswerMuted', () => {
	it('needs a record that is silenced or has every channel off', () => {
		expect(isAnswerMuted(null)).toBe(false);
		expect(isAnswerMuted({ getInAppNotification: true })).toBe(false);
		expect(isAnswerMuted({ getInAppNotification: true, notificationFrequency: NONE })).toBe(true);
		expect(
			isAnswerMuted({
				getInAppNotification: false,
				getPushNotification: false,
				getEmailNotification: false,
			}),
		).toBe(true);
	});
});
