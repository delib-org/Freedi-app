import { ReactElement } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import {
	NotificationFrequency,
	QuestionNotifyLevel,
	Statement,
	StatementSubscription,
	StatementType,
} from '@freedi/shared-types';

type RecordState = StatementSubscription | null | undefined;
let mockRecords: Record<string, RecordState> = {};
const setLevel = jest.fn();
const setChannel = jest.fn();
const setTick = jest.fn();
const follow = jest.fn();
const mute = jest.fn();
const general = jest.fn();
const mockNavigate = jest.fn();
const mockCreator = { uid: 'u1', displayName: 'U' };

jest.mock('react-router', () => ({
	...jest.requireActual('react-router'),
	useNavigate: () => mockNavigate,
}));
jest.mock('@/controllers/hooks/useTranslation', () => ({
	useTranslation: () => ({ t: (key: string) => key, currentLanguage: 'en' }),
}));
jest.mock('@/controllers/hooks/reduxHooks', () => ({ useAppSelector: () => mockCreator }));
jest.mock('@/controllers/hooks/useOwnSubscription', () => ({
	useOwnSubscription: (id: string) => mockRecords[id],
}));
jest.mock('@/controllers/db/subscriptions/answerNotifyChoices', () => ({
	setAnswerNotifyChoice: (...a: unknown[]) => setTick(...a),
}));
jest.mock('@/controllers/db/subscriptions/followAndMute', () => ({
	setQuestionNotifyLevel: (...a: unknown[]) => setLevel(...a),
	setNotifyChannel: (...a: unknown[]) => setChannel(...a),
	followAnswer: (...a: unknown[]) => follow(...a),
	muteAnswer: (...a: unknown[]) => mute(...a),
}));
jest.mock('@/controllers/db/notificationSettings/db_notificationSettings', () => ({
	getNotificationSettings: () => general(),
}));
jest.mock('@/services/notificationService', () => ({ notificationService: {} }));
jest.mock('../answerNotifyPrompt/pushState', () => ({ detectPushState: () => 'granted' }));
jest.mock('@/redux/creator/creatorSlice', () => ({ creatorSelector: jest.fn() }));
jest.mock('@/utils/errorHandling', () => ({ logError: jest.fn() }));

import AnswerFollowRow from '../AnswerFollowRow';
import NotificationSettingsButton from '../NotificationSettingsButton';

const make = (statementId: string, statementType: StatementType) =>
	({ statementId, statementType, parentId: 'q1', creator: { uid: 'other' } }) as Statement;
const question = make('q1', StatementType.question);
const answer = make('a1', StatementType.option);
const record = (fields: Partial<StatementSubscription> = {}) =>
	({ getInAppNotification: true, ...fields }) as StatementSubscription;

async function renderInRouter(element: ReactElement): Promise<void> {
	await act(async () => {
		render(<MemoryRouter>{element}</MemoryRouter>);
	});
}
const openPanel = (statement: Statement) =>
	renderInRouter(<NotificationSettingsButton statement={statement} startsOpen />);

beforeEach(() => {
	jest.clearAllMocks();
	mockRecords = { q1: null, a1: null, s1: null };
	for (const fn of [setLevel, setChannel, setTick, follow, mute]) fn.mockResolvedValue(undefined);
	general.mockResolvedValue({ defaultChannels: { inApp: true, push: true, email: true } });
});

describe('a question: what, then how', () => {
	it('with nothing chosen says so, ticks no level and locks the channels', async () => {
		await openPanel(question);
		expect(screen.getByText('notify.level.none')).toBeInTheDocument();
		screen.getAllByRole('radio').forEach((radio) => expect(radio).not.toBeChecked());
		expect(screen.getByLabelText('In-App Notifications')).toBeDisabled();
		expect(screen.queryByText('notify.channel.allOff')).toBeNull();
	});

	it('saves a level at once', async () => {
		await openPanel(question);
		fireEvent.click(screen.getByLabelText('notify.level.everything'));
		expect(setLevel).toHaveBeenCalledWith(
			question,
			mockCreator,
			QuestionNotifyLevel.everything,
			null,
		);
	});

	it('shows the level beside the row name, and the two ticks under Normal only', async () => {
		mockRecords.q1 = record({ notifyOnReplies: false });
		await openPanel(question);
		expect(screen.getByRole('button', { name: /Notifications/ })).toHaveTextContent(
			'notify.level.normal',
		);
		expect(screen.getByLabelText('New answers to this question')).toBeChecked();
		const replies = screen.getByLabelText('Replies to my answers');
		expect(replies).not.toBeChecked();
		fireEvent.click(replies);
		expect(setTick).toHaveBeenCalledWith(question, mockCreator, 'notifyOnReplies', true);
	});

	it('hides the ticks on Everything', async () => {
		mockRecords.q1 = record({ notifyOnAllReplies: true });
		await openPanel(question);
		expect(screen.queryByLabelText('Replies to my answers')).toBeNull();
	});

	it('says when nothing can arrive, but not on Quiet', async () => {
		mockRecords.q1 = record({ getInAppNotification: false });
		await openPanel(question);
		expect(screen.getByText('notify.channel.allOff')).toBeInTheDocument();
	});

	it('does not warn on Quiet', async () => {
		mockRecords.q1 = record({
			getInAppNotification: false,
			notificationFrequency: NotificationFrequency.NONE,
		});
		await openPanel(question);
		expect(screen.queryByText('notify.channel.allOff')).toBeNull();
	});

	it('a channel off in the general settings is locked and leads there', async () => {
		general.mockResolvedValue({ defaultChannels: { inApp: true, push: true, email: false } });
		mockRecords.q1 = record({ getEmailNotification: true });
		await openPanel(question);
		expect(screen.getByLabelText('Email Notifications')).toBeDisabled();
		expect(screen.getByLabelText('Email Notifications')).not.toBeChecked();
		expect(screen.getByText('notify.channel.offGenerally')).toHaveAttribute(
			'href',
			'/my/check-notifications',
		);
	});

	it('shows the level at once, while it is still being saved', async () => {
		setLevel.mockReturnValue(new Promise(() => undefined));
		await openPanel(question);
		fireEvent.click(screen.getByLabelText('notify.level.everything'));
		expect(screen.getByLabelText('notify.level.everything')).toBeChecked();
	});

	it('a refused save puts the level back and says so', async () => {
		setLevel.mockRejectedValue(new Error('offline'));
		await openPanel(question);
		fireEvent.click(screen.getByLabelText('notify.level.quiet'));
		expect(await screen.findByRole('alert')).toHaveTextContent('Could not save');
		expect(screen.getByLabelText('notify.level.quiet')).not.toBeChecked();
	});
});

it('a space has channels only, and says it is for this space', async () => {
	await openPanel(make('s1', StatementType.group));
	expect(screen.getByText('notify.space.scope')).toBeInTheDocument();
	expect(screen.queryByRole('radio')).toBeNull();
	fireEvent.click(screen.getByLabelText('In-App Notifications'));
	expect(setChannel).toHaveBeenCalledWith(
		expect.objectContaining({ statementId: 's1' }),
		mockCreator,
		'getInAppNotification',
		true,
	);
});

describe('an answer: one row', () => {
	it('offers Follow when nothing reaches the person', async () => {
		await renderInRouter(<AnswerFollowRow answer={answer} />);
		const row = screen.getByRole('button', { name: /notify.answer.follow/ });
		expect(row).toHaveTextContent('notify.answer.notFollowing');
		fireEvent.click(row);
		expect(follow).toHaveBeenCalledWith(answer, mockCreator, null);
	});

	it('offers Mute to a follower and says why they follow', async () => {
		mockRecords.a1 = record();
		await renderInRouter(<AnswerFollowRow answer={answer} />);
		const row = screen.getByRole('button', { name: /notify.answer.mute/ });
		expect(row).toHaveTextContent('notify.answer.following: notify.answer.whyTookPart');
		fireEvent.click(row);
		expect(mute).toHaveBeenCalledWith(answer, mockCreator);
	});

	it('on a Quiet question leads to the question instead of changing the answer', async () => {
		mockRecords.q1 = record({ notificationFrequency: NotificationFrequency.NONE });
		const onLeave = jest.fn();
		await renderInRouter(<AnswerFollowRow answer={answer} onLeave={onLeave} />);
		fireEvent.click(screen.getByRole('button', { name: /notify.answer.changeOnQuestion/ }));
		expect(onLeave).toHaveBeenCalled();
		expect(mockNavigate).toHaveBeenCalledWith('/statement/q1', {
			state: { openNotifications: true },
		});
		expect(follow).not.toHaveBeenCalled();
	});

	it('waits until the state is known', async () => {
		mockRecords.a1 = undefined;
		await renderInRouter(<AnswerFollowRow answer={answer} />);
		expect(screen.getByRole('button')).toBeDisabled();
	});
});
