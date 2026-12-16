import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { Statement, StatementType } from '@freedi/shared-types';
import { renderWithProviders } from '@/test-utils/test-utils';
import { toggleStatementHide } from '@/controllers/db/statements/statementVisibility';
import { triggerSynthesizeSelected } from '@/controllers/db/synthesis/synthesisOperations';
import { listenSynthesisProgress } from '@/controllers/db/synthesis/listenSynthesisProgress';
import BallotEditor from '../BallotEditor';

jest.mock('@/controllers/hooks/useTranslation', () => ({
	useTranslation: () => ({ t: (k: string) => k, dir: 'ltr' }),
}));
jest.mock('@/controllers/db/statements/statementVisibility', () => ({
	toggleStatementHide: jest.fn(),
}));
jest.mock('@/controllers/db/synthesis/synthesisOperations', () => ({
	triggerSynthesizeSelected: jest.fn(),
}));
jest.mock('@/controllers/db/synthesis/listenSynthesisProgress', () => ({
	listenSynthesisProgress: jest.fn(() => jest.fn()),
}));
jest.mock('@/view/components/integrateSuggestions/IntegrateSuggestionsModal', () => ({
	__esModule: true,
	default: ({ sourceStatementId }: { sourceStatementId: string }) => (
		<div data-testid="merge">{sourceStatementId}</div>
	),
}));

const hideMock = toggleStatementHide as jest.Mock;
const synthMock = triggerSynthesizeSelected as jest.Mock;
const listenMock = listenSynthesisProgress as jest.Mock;

const answer = (id: string, extra = {}): Statement =>
	({
		statementId: id,
		statement: id,
		parentId: 'q',
		statementType: StatementType.option,
		...extra,
	}) as Statement;
const question = { statementId: 'q', statementType: StatementType.question } as Statement;

function renderEditor(ballot: Statement[], hidden: Statement[] = []) {
	const onStatus = jest.fn();
	renderWithProviders(
		<BallotEditor
			statement={question}
			ballot={ballot}
			loaded={[...ballot, ...hidden]}
			onStatus={onStatus}
		/>,
	);

	return onStatus;
}

describe('BallotEditor', () => {
	beforeEach(() => jest.clearAllMocks());

	it('sends only the answers that are not combined yet', async () => {
		synthMock.mockResolvedValue({});
		renderEditor([answer('a'), answer('b'), answer('c', { isCluster: true })]);
		fireEvent.click(screen.getByTestId('ballot-combine-all'));

		await waitFor(() => expect(synthMock).toHaveBeenCalledWith('q', ['a', 'b']));
	});

	it('has nothing to combine with a single answer', () => {
		renderEditor([answer('a')]);
		expect(screen.getByTestId('ballot-combine-all')).toBeDisabled();
	});

	it.each([
		['completed', 'ballot.combineDone'],
		['failed', 'ballot.combineFailed'],
	])('follows the run and says it %s', async (status, message) => {
		synthMock.mockResolvedValue({});
		renderEditor([answer('a'), answer('b')]);
		const report = listenMock.mock.calls[0][1];
		fireEvent.click(screen.getByTestId('ballot-combine-all'));
		await waitFor(() => expect(synthMock).toHaveBeenCalled());

		// The last run's doc is still there: nothing has ended yet.
		act(() => report({ status: 'completed', processedCount: 5, failedCount: 0, enqueuedCount: 5 }));
		expect(screen.getByText('ballot.combineAllHint')).toBeInTheDocument();

		act(() => report({ status: 'running', processedCount: 1, failedCount: 0, enqueuedCount: 2 }));
		expect(screen.getByText('ballot.combining')).toBeInTheDocument();

		act(() => report({ status, processedCount: 2, failedCount: 0, enqueuedCount: 2 }));
		expect(screen.getByText(message)).toBeInTheDocument();
	});

	it('says so when the run could not start', async () => {
		synthMock.mockRejectedValue(new Error('denied'));
		renderEditor([answer('a'), answer('b')]);
		fireEvent.click(screen.getByTestId('ballot-combine-all'));
		expect(await screen.findByText('ballot.combineFailed')).toBeInTheDocument();
		expect(screen.getByTestId('ballot-combine-all')).toBeEnabled();
	});

	it('hides an answer, and offers hidden ones back', async () => {
		hideMock.mockResolvedValue(true);
		const onStatus = renderEditor([answer('a')], [answer('off', { hide: true })]);
		fireEvent.click(screen.getByTestId('ballot-edit-list'));
		expect(screen.getByRole('button', { name: 'ballot.showAnswer' })).toBeInTheDocument();

		fireEvent.click(screen.getByRole('button', { name: 'ballot.hideAnswer' }));
		expect(hideMock).toHaveBeenCalledWith('a');
		await waitFor(() => expect(onStatus).toHaveBeenCalledWith('Saved'));
	});

	it('opens the merge dialog on one answer', () => {
		renderEditor([answer('a')]);
		fireEvent.click(screen.getByTestId('ballot-edit-list'));
		fireEvent.click(screen.getByRole('button', { name: 'ballot.combineAnswer' }));
		expect(screen.getByTestId('merge')).toHaveTextContent('a');
	});
});
