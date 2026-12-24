import { renderHook } from '@testing-library/react';
import { StatementType, type Creator } from '@freedi/shared-types';
import {
	listenToStatement,
	listenToStatementSubscription,
} from '@/controllers/db/statements/listenToStatements';
import { useHostLevelListeners } from '../useHostLevelListeners';

interface Level {
	statementId: string;
	parentId: string;
	statementType: StatementType;
	topParentId: string;
}

const mockStop = jest.fn();
const mockLevels: Record<string, Level> = {};

jest.mock('@/controllers/db/statements/listenToStatements', () => ({
	listenToStatement: jest.fn(() => mockStop),
	listenToStatementSubscription: jest.fn(() => mockStop),
}));
jest.mock('@/controllers/hooks/reduxHooks', () => ({
	useAppSelector: (selector: (state: unknown) => unknown) => selector({}),
}));
jest.mock('@/redux/statements/statementsSlice', () => ({
	statementSelector: (id: string | undefined) => () => (id ? mockLevels[id] : undefined),
}));

const ME = { uid: 'me', displayName: 'Me' } as Creator;
const add = (statementId: string, parentId: string, statementType: StatementType) => {
	mockLevels[statementId] = { statementId, parentId, statementType, topParentId: 'space' };
};
const opened = () => (listenToStatement as jest.Mock).mock.calls.map(([id]) => id);

beforeEach(() => {
	jest.clearAllMocks();
	add('space', 'top', StatementType.group);
	add('q', 'space', StatementType.question);
	add('answer', 'q', StatementType.option);
	add('message', 'answer', StatementType.statement);
});

describe('useHostLevelListeners', () => {
	it.each([
		['q', []],
		['answer', ['q', 'space']],
		['message', ['answer', 'q', 'space']],
	])('on %s opens %j', (id, levels) => {
		renderHook(() => useHostLevelListeners(id, ME));
		expect(opened()).toEqual(levels);
		expect((listenToStatementSubscription as jest.Mock).mock.calls).toEqual(
			(levels as string[]).map((level) => [level, ME]),
		);
	});

	it('opens nothing before the person is known', () => {
		renderHook(() => useHostLevelListeners('answer', null));
		expect(opened()).toEqual([]);
	});

	it('stops every listener on leaving', () => {
		const { unmount } = renderHook(() => useHostLevelListeners('answer', ME));
		unmount();
		expect(mockStop).toHaveBeenCalledTimes(4);
	});
});
