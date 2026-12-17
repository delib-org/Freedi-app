import {
	NotificationFrequency,
	QuestionNotifyLevel,
	Statement,
	StatementSubscription,
} from '@freedi/shared-types';

const save = jest.fn();
const enable = jest.fn();
const register = jest.fn();
const DELETED = 'DELETED';

jest.mock('firebase/firestore', () => ({ deleteField: () => 'DELETED' }));
jest.mock('@/utils/firebaseUtils', () => ({ getCurrentTimestamp: () => 1000 }));
jest.mock('@/utils/errorHandling', () => ({ logError: jest.fn() }));
jest.mock('@/services/notificationService', () => ({
	notificationService: { registerForStatementNotifications: (...a: unknown[]) => register(...a) },
}));
jest.mock('../ownSubscription', () => ({
	saveOnOwnSubscription: (...a: unknown[]) => save(...a),
	enableChannelsFor: (...a: unknown[]) => enable(...a),
}));

import {
	followAnswer,
	muteAnswer,
	setNotifyChannel,
	setQuestionNotifyLevel,
} from '../followAndMute';

const question = { statementId: 'q1' } as Statement;
const answer = { statementId: 'a1' } as Statement;
const creator = { uid: 'u1', displayName: 'U', email: 'u@example.com' };
const withFrequency = (notificationFrequency: NotificationFrequency) =>
	({ notificationFrequency }) as StatementSubscription;
const silent = withFrequency(NotificationFrequency.NONE);
const daily = withFrequency(NotificationFrequency.DAILY);
const savedFields = () => save.mock.calls[0][2];

describe('followAndMute', () => {
	beforeEach(() => {
		jest.clearAllMocks();
		save.mockResolvedValue(undefined);
		enable.mockResolvedValue(undefined);
	});

	describe('setQuestionNotifyLevel', () => {
		it('Everything adds all replies, ends the silence and turns a channel on', async () => {
			await setQuestionNotifyLevel(question, creator, QuestionNotifyLevel.everything, silent);
			expect(savedFields()).toEqual({
				notifyOnAllReplies: true,
				notificationFrequency: DELETED,
				notifyNotChosen: DELETED,
				notifyPromptClosedAt: 1000,
			});
			expect(enable).toHaveBeenCalledWith(question, creator);
		});

		it('Normal keeps a daily choice', async () => {
			await setQuestionNotifyLevel(question, creator, QuestionNotifyLevel.normal, daily);
			expect(savedFields()).toEqual({
				notifyOnAllReplies: DELETED,
				notifyNotChosen: DELETED,
				notifyPromptClosedAt: 1000,
			});
		});

		it('Quiet silences and turns no channel on', async () => {
			await setQuestionNotifyLevel(question, creator, QuestionNotifyLevel.quiet, null);
			expect(savedFields()).toEqual({
				notifyOnAllReplies: DELETED,
				notificationFrequency: NotificationFrequency.NONE,
				notifyNotChosen: DELETED,
				notifyPromptClosedAt: 1000,
			});
			expect(enable).not.toHaveBeenCalled();
		});

		it('a refused save reaches the caller', async () => {
			save.mockRejectedValue(new Error('denied'));
			await expect(
				setQuestionNotifyLevel(question, creator, QuestionNotifyLevel.quiet, null),
			).rejects.toThrow('denied');
		});
	});

	it('following ends a mute; muting writes the silence', async () => {
		await followAnswer(answer, creator, silent);
		expect(savedFields()).toEqual({ notificationFrequency: DELETED });
		expect(enable).toHaveBeenCalledWith(answer, creator);

		save.mockClear();
		await muteAnswer(answer, creator);
		expect(savedFields()).toEqual({ notificationFrequency: NotificationFrequency.NONE });
	});

	it('a refused follow or mute reaches the caller', async () => {
		save.mockRejectedValue(new Error('denied'));
		await expect(followAnswer(answer, creator, null)).rejects.toThrow('denied');
		await expect(muteAnswer(answer, creator)).rejects.toThrow('denied');
	});

	describe('setNotifyChannel', () => {
		it('stores an address only when email is turned on', async () => {
			await setNotifyChannel(question, creator, 'getEmailNotification', true);
			expect(savedFields()).toEqual({
				getEmailNotification: true,
				'user.email': 'u@example.com',
			});
			save.mockClear();
			await setNotifyChannel(question, creator, 'getEmailNotification', false);
			expect(savedFields()).toEqual({ getEmailNotification: false });
		});

		it('registers this device when push is turned on', async () => {
			await setNotifyChannel(question, creator, 'getPushNotification', true);
			expect(register).toHaveBeenCalledWith('u1', null, 'q1');
		});

		it('a refused save reaches the caller', async () => {
			save.mockRejectedValue(new Error('denied'));
			await expect(
				setNotifyChannel(question, creator, 'getInAppNotification', false),
			).rejects.toThrow('denied');
		});
	});
});
