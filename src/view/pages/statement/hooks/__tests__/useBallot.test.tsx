import { ReactNode } from 'react';
import { act, renderHook, waitFor } from '@testing-library/react';
import { configureStore } from '@reduxjs/toolkit';
import { Provider } from 'react-redux';
import { CutoffBy, EvaluationUI, ResultsBy, Statement, StatementType } from '@freedi/shared-types';
import answerViews from '@/redux/answerViews/answerViewsSlice';
import statements, { setStatements } from '@/redux/statements/statementsSlice';
import { creatorSlice } from '@/redux/creator/creatorSlice';
import { fetchTopAnswers } from '@/controllers/db/statements/topAnswers';
import { useBallot } from '../useBallot';

jest.mock('@/controllers/db/statements/topAnswers', () => ({ fetchTopAnswers: jest.fn() }));
jest.mock('@/controllers/db/statements/optimizedListeners', () => ({
	listenToMindMapClusters: jest.fn(() => jest.fn()),
}));
jest.mock('@/controllers/db/statements/answerBatch', () => ({
	listenToBatchAnswers: jest.fn(() => jest.fn()),
}));
jest.mock('@/utils/errorHandling', () => ({
	...jest.requireActual('@/utils/errorHandling'),
	logError: jest.fn(),
}));

const mockFetch = fetchTopAnswers as jest.MockedFunction<typeof fetchTopAnswers>;

function answer(id: string, consensus: number): Statement {
	return {
		statementId: id,
		statement: id,
		statementType: StatementType.option,
		parentId: 'q',
		creatorId: 'other',
		consensus,
		createdAt: 1,
		lastUpdate: 1,
	} as Statement;
}

function question(statementSettings: Statement['statementSettings']): Statement {
	return {
		statementId: 'q',
		statement: 'q',
		statementType: StatementType.question,
		parentId: 'top',
		evaluationSettings: { evaluationUI: EvaluationUI.voting },
		resultsSettings: {
			resultsBy: ResultsBy.consensus,
			cutoffBy: CutoffBy.topOptions,
			numberOfResults: 2,
		},
		statementSettings,
	} as Statement;
}

/** Two pages: the best two answers, then the rest. */
function renderBallot(statementSettings: Statement['statementSettings']) {
	const store = configureStore({
		reducer: { statements, answerViews, creator: creatorSlice.reducer },
		preloadedState: { creator: { creator: { uid: 'me' } } } as never,
	});
	mockFetch.mockImplementation(async (_id, after) => {
		const loaded = after ? [answer('c', 0.2)] : [answer('a', 0.9), answer('b', 0.5)];
		store.dispatch(setStatements(loaded));
		const last = loaded[loaded.length - 1];

		return {
			ids: loaded.map((item) => item.statementId),
			hasMore: !after,
			cursor: { consensus: last.consensus, statementId: last.statementId },
		};
	});
	const statement = question(statementSettings);
	const wrapper = ({ children }: { children: ReactNode }) => (
		<Provider store={store}>{children}</Provider>
	);

	return renderHook(() => useBallot(statement, false).ballot.map((item) => item.statementId), {
		wrapper,
	});
}

describe('useBallot', () => {
	beforeEach(() => jest.clearAllMocks());

	it('reads every answer when all of them are on the ballot', async () => {
		const { result } = renderBallot({});
		await waitFor(() => expect(result.current).toEqual(['a', 'b', 'c']));
		expect(mockFetch).toHaveBeenCalledTimes(2);
	});

	it('stops once the top answers are known', async () => {
		const { result } = renderBallot({ inVotingGetOnlyResults: true });
		await waitFor(() => expect(result.current).toEqual(['a', 'b']));
		await act(async () => undefined);
		expect(mockFetch).toHaveBeenCalledTimes(1);
	});

	it('reads on while participants may add answers, which can rank anywhere', async () => {
		renderBallot({ inVotingGetOnlyResults: true, enableAddVotingOption: true });
		await waitFor(() => expect(mockFetch).toHaveBeenCalledTimes(2));
	});

	it('does not retry a failed page in a loop', async () => {
		const { result } = renderBallot({});
		await waitFor(() => expect(result.current).toHaveLength(3));
		jest.clearAllMocks();

		mockFetch.mockReset();
		mockFetch.mockRejectedValue(new Error('offline'));
		const failing = configureStore({
			reducer: { statements, answerViews, creator: creatorSlice.reducer },
		});
		const statement = question({});
		renderHook(() => useBallot(statement, false), {
			wrapper: ({ children }: { children: ReactNode }) => (
				<Provider store={failing}>{children}</Provider>
			),
		});
		await waitFor(() => expect(mockFetch).toHaveBeenCalled());
		await act(async () => undefined);
		expect(mockFetch).toHaveBeenCalledTimes(1);
	});
});
