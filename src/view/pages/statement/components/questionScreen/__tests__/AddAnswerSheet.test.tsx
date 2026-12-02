import type { ReactNode } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { Statement, StatementType } from '@freedi/shared-types';
import AddAnswerSheet from '../AddAnswerSheet';
import { initialFlowState } from '../../addStatement/createStatementFlow';

const flow = {
	state: { ...initialFlowState },
	config: { preCheck: false, multiSplit: false, similarity: false },
	setDraft: jest.fn(),
	submit: jest.fn(),
	preCheck: { publish: jest.fn(), close: jest.fn() },
	multi: { confirm: jest.fn(), dismiss: jest.fn(), cancel: jest.fn() },
	similarity: { support: jest.fn(), continueOwn: jest.fn(), back: jest.fn() },
	retry: jest.fn(),
	abandon: jest.fn(),
};

let mockOnDone: (createdIds: string[]) => void = () => undefined;

jest.mock('../../addStatement/useCreateStatementFlow', () => ({
	useCreateStatementFlow: (options: { onDone: (createdIds: string[]) => void }) => {
		mockOnDone = options.onDone;

		return flow;
	},
}));
const idlePhrasing = {
	status: 'idle',
	isVisible: true,
	canAsk: false,
	original: null as { title: string; description: string } | null,
	proposal: null as { title: string; description: string } | null,
	ask: jest.fn(),
	cancel: jest.fn(),
	closeProposal: jest.fn(),
};
let phrasing = { ...idlePhrasing };
let phrasingOptions: { isOffered?: boolean } = {};

jest.mock('../../addStatement/usePhrasingHelp', () => ({
	usePhrasingHelp: (options: { isOffered: boolean }) => {
		phrasingOptions = options;

		return phrasing;
	},
}));
jest.mock('@/controllers/hooks/useTranslation', () => ({
	useTranslation: () => ({ t: (key: string) => key }),
}));
jest.mock('@/services/analytics', () => ({ uxAnalytics: { addAnswerStarted: jest.fn() } }));
jest.mock('@/view/components/atomic/molecules/Sheet/Sheet', () => ({
	__esModule: true,
	default: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
jest.mock('@/view/components/multiSuggestion', () => ({
	MultiSuggestionPreviewModal: () => null,
}));
jest.mock('../../popperHebbian/refinery/IdeaRefineryModal', () => ({
	__esModule: true,
	default: () => null,
}));

const statement = { statementId: 'q1' } as unknown as Statement;
const HINT = 'add-answer-similar-hint';

function renderSheet(): void {
	render(<AddAnswerSheet statement={statement} onClose={jest.fn()} onAnswerAdded={jest.fn()} />);
}

describe('AddAnswerSheet', () => {
	beforeEach(() => {
		flow.state = { ...initialFlowState };
		flow.config = { preCheck: false, multiSplit: false, similarity: false };
		phrasing = { ...idlePhrasing };
		jest.clearAllMocks();
	});

	it('does not promise a similarity check that will not run', () => {
		renderSheet();

		expect(screen.queryByTestId(HINT)).not.toBeInTheDocument();
	});

	it('shows the hint when the check is on', () => {
		flow.config = { ...flow.config, similarity: true };
		renderSheet();

		expect(screen.getByTestId(HINT)).toBeInTheDocument();
	});

	it('shows the moderator message with the draft still open', () => {
		flow.state = { ...initialFlowState, rejection: 'Please rephrase' };
		renderSheet();

		expect(screen.getByRole('alert')).toHaveTextContent('Please rephrase');
		expect(screen.getByTestId('add-answer-text')).toBeInTheDocument();
	});

	it('reports the last created answer and closes', () => {
		const onClose = jest.fn();
		const onAnswerAdded = jest.fn();
		render(
			<AddAnswerSheet statement={statement} onClose={onClose} onAnswerAdded={onAnswerAdded} />,
		);

		mockOnDone(['a1', 'a2']);

		expect(onAnswerAdded).toHaveBeenCalledWith('a2');
		expect(onClose).toHaveBeenCalled();
	});

	it('closes without reporting when a similar answer was supported instead', () => {
		const onClose = jest.fn();
		const onAnswerAdded = jest.fn();
		render(
			<AddAnswerSheet statement={statement} onClose={onClose} onAnswerAdded={onAnswerAdded} />,
		);

		mockOnDone([]);

		expect(onAnswerAdded).not.toHaveBeenCalled();
		expect(onClose).toHaveBeenCalled();
	});

	describe('phrasing help', () => {
		const question = (settings?: Record<string, boolean>) =>
			({
				statementId: 'q1',
				statementType: StatementType.question,
				statementSettings: settings,
			}) as unknown as Statement;
		const original = { title: 'close main st to cars', description: '' };
		const proposal = { title: 'Close Main Street to cars', description: 'On Fridays.' };

		function renderFor(parent: Statement): void {
			render(<AddAnswerSheet statement={parent} onClose={jest.fn()} onAnswerAdded={jest.fn()} />);
		}

		it('is offered by default, and not when the host turned it off', () => {
			renderFor(question());
			expect(phrasingOptions.isOffered).toBe(true);

			renderFor(question({ enableAIImprovement: false }));
			expect(phrasingOptions.isOffered).toBe(false);
		});

		it('is not offered when the structured-debate refinery will rewrite the idea', () => {
			flow.config = { ...flow.config, preCheck: true };
			renderFor(question());

			expect(phrasingOptions.isOffered).toBe(false);
		});

		it('sits in the writing view, between the text and the Add button', () => {
			renderFor(question());

			const text = screen.getByTestId('add-answer-text');
			const ask = screen.getByTestId('phrasing-ask');
			const add = screen.getByTestId('add-answer-submit');
			expect(text.compareDocumentPosition(ask) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
			expect(ask.compareDocumentPosition(add) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
		});

		it('while loading, the text is read-only and Add is inactive', () => {
			phrasing = { ...idlePhrasing, status: 'loading' };
			renderFor(question());
			fireEvent.change(screen.getByTestId('add-answer-text'), {
				target: { value: 'close main st to cars' },
			});

			expect(screen.getByTestId('add-answer-text')).toHaveAttribute('readonly');
			expect(screen.getByTestId('add-answer-submit')).toBeDisabled();
		});

		it('the proposal replaces the writing view and publishes nothing', () => {
			phrasing = { ...idlePhrasing, status: 'proposal', original, proposal };
			renderFor(question());

			expect(screen.getByTestId('phrasing-proposal')).toBeInTheDocument();
			expect(screen.queryByTestId('add-answer-text')).not.toBeInTheDocument();
			expect(screen.queryByTestId('add-answer-submit')).not.toBeInTheDocument();

			fireEvent.click(screen.getByTestId('phrasing-use'));

			expect(flow.setDraft).toHaveBeenCalledWith(proposal);
			expect(phrasing.closeProposal).toHaveBeenCalled();
			expect(flow.submit).not.toHaveBeenCalled();
		});

		it('"Keep my wording" leaves the draft untouched', () => {
			phrasing = { ...idlePhrasing, status: 'proposal', original, proposal };
			renderFor(question());

			fireEvent.click(screen.getByTestId('phrasing-keep'));

			expect(flow.setDraft).not.toHaveBeenCalled();
			expect(flow.submit).not.toHaveBeenCalled();
		});

		it('an error leaves Add active', () => {
			phrasing = { ...idlePhrasing, status: 'error' };
			renderFor(question());
			fireEvent.change(screen.getByTestId('add-answer-text'), {
				target: { value: 'close main st to cars' },
			});

			expect(screen.getByTestId('phrasing-error')).toBeInTheDocument();
			expect(screen.getByTestId('add-answer-submit')).toBeEnabled();
		});
	});
});
