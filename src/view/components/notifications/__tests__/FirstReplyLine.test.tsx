import { act, fireEvent, render, screen } from '@testing-library/react';
import { Statement } from '@freedi/shared-types';
import { UI } from '@/constants/common';
import { AnswerFollowReason } from '@/helpers/answerFollowState';

const toggle = jest.fn();
const mockFollow = jest.fn();
let mockStatements: Partial<Statement>[] = [];

jest.mock('@/controllers/hooks/useTranslation', () => ({
	useTranslation: () => ({ t: (key: string) => key }),
}));
jest.mock('@/redux/creator/creatorSlice', () => ({
	creatorSelector: () => ({ uid: 'u1' }),
}));
jest.mock('@/controllers/hooks/reduxHooks', () => ({
	useAppSelector: (selector: (state: unknown) => unknown) =>
		selector({ statements: { statements: mockStatements } }),
}));
jest.mock('@/controllers/hooks/useAnswerFollow', () => ({
	useAnswerFollow: () => mockFollow(),
}));
jest.mock('@/utils/firebaseUtils', () => ({ getCurrentTimestamp: () => 100 }));

import FirstReplyLine from '../FirstReplyLine';

const answer = { statementId: 'a1' } as Statement;
const reply = (fields: Partial<Statement> = {}) =>
	({ createdAt: 150, creator: { uid: 'u1' }, parentId: 'a1', ...fields }) as Statement;
const followingSince = (createdAt: number, reason = AnswerFollowReason.tookPart) => ({
	reason,
	answerRecord: { createdAt },
	toggle,
});

describe('FirstReplyLine', () => {
	beforeEach(() => {
		jest.useFakeTimers();
		jest.clearAllMocks();
		mockFollow.mockReturnValue(followingSince(150));
		mockStatements = [reply()];
	});
	afterEach(() => jest.useRealTimers());

	it('shows after the first reply, offers Mute, and leaves by itself', () => {
		render(<FirstReplyLine answer={answer} />);
		expect(screen.getByText('notify.answer.nowFollowing')).toBeInTheDocument();
		fireEvent.click(screen.getByText('notify.answer.mute'));
		expect(toggle).toHaveBeenCalled();
		act(() => {
			jest.advanceTimersByTime(UI.FIRST_REPLY_LINE_DURATION);
		});
		expect(screen.queryByText('notify.answer.nowFollowing')).toBeNull();
	});

	it('covers a reply deeper in the discussion', () => {
		mockStatements = [reply({ parentId: 'm1', parents: ['q1', 'a1', 'm1'] })];
		render(<FirstReplyLine answer={answer} />);
		expect(screen.getByText('notify.answer.nowFollowing')).toBeInTheDocument();
	});

	it('is silent for someone who already followed', () => {
		mockFollow.mockReturnValue(followingSince(20));
		render(<FirstReplyLine answer={answer} />);
		expect(screen.queryByText('notify.answer.nowFollowing')).toBeNull();
	});

	it('is silent on a Quiet question', () => {
		mockFollow.mockReturnValue(followingSince(150, AnswerFollowReason.questionQuiet));
		render(<FirstReplyLine answer={answer} />);
		expect(screen.queryByText('notify.answer.nowFollowing')).toBeNull();
	});

	it('reads nothing before a reply, and ignores old or other people’s replies', () => {
		mockStatements = [
			reply({ createdAt: 50 }),
			reply({ creator: { uid: 'u2' } as Statement['creator'] }),
		];
		render(<FirstReplyLine answer={answer} />);
		expect(mockFollow).not.toHaveBeenCalled();
	});
});
