import { fireEvent, render, screen } from '@testing-library/react';
import PhrasingHelp from '../PhrasingHelp';
import type { PhrasingHelpModel } from '../usePhrasingHelp';

jest.mock('@/controllers/hooks/useTranslation', () => ({
	useTranslation: () => ({ t: (key: string) => key }),
}));

function model(overrides: Partial<PhrasingHelpModel> = {}): PhrasingHelpModel {
	return {
		status: 'idle',
		isVisible: true,
		canAsk: true,
		original: null,
		proposal: null,
		ask: jest.fn(),
		cancel: jest.fn(),
		closeProposal: jest.fn(),
		...overrides,
	};
}

const original = { title: 'close main st to cars', description: '' };
const proposal = { title: 'Close Main Street to cars', description: 'On Fridays.' };

describe('PhrasingHelp', () => {
	it('hidden: renders nothing', () => {
		const { container } = render(
			<PhrasingHelp model={model({ isVisible: false })} onApply={jest.fn()} />,
		);

		expect(container).toBeEmptyDOMElement();
	});

	it('idle: the entry point asks on tap', () => {
		const current = model();
		render(<PhrasingHelp model={current} onApply={jest.fn()} />);

		fireEvent.click(screen.getByTestId('phrasing-ask'));

		expect(screen.getByTestId('phrasing-ask')).toHaveTextContent('phrasing.ask');
		expect(current.ask).toHaveBeenCalledTimes(1);
	});

	it('idle, text too short: the entry point is present but inactive, with no message', () => {
		render(<PhrasingHelp model={model({ canAsk: false })} onApply={jest.fn()} />);

		expect(screen.getByTestId('phrasing-ask')).toBeDisabled();
		expect(screen.queryByRole('status')).not.toBeInTheDocument();
	});

	it('loading: says so and lets the participant stop waiting', () => {
		const current = model({ status: 'loading' });
		render(<PhrasingHelp model={current} onApply={jest.fn()} />);

		expect(screen.getByRole('status')).toHaveTextContent('phrasing.loading');
		expect(screen.queryByTestId('phrasing-ask')).not.toBeInTheDocument();
		fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
		expect(current.cancel).toHaveBeenCalled();
	});

	describe('proposal', () => {
		function renderProposal() {
			const current = model({ status: 'proposal', original, proposal });
			const onApply = jest.fn();
			render(<PhrasingHelp model={current} onApply={onApply} />);

			return { current, onApply };
		}

		it('shows the participant wording before the suggested one', () => {
			renderProposal();
			const text = screen.getByTestId('phrasing-proposal').textContent ?? '';

			expect(text).toContain('phrasing.intro');
			expect(text.indexOf('phrasing.yours')).toBeLessThan(text.indexOf('phrasing.suggested'));
			expect(text.indexOf(original.title)).toBeLessThan(text.indexOf(proposal.title));
			expect(text).toContain('On Fridays.');
		});

		it('"Use this wording" hands the proposal to the sheet and closes', () => {
			const { current, onApply } = renderProposal();

			fireEvent.click(screen.getByTestId('phrasing-use'));

			expect(onApply).toHaveBeenCalledWith(proposal, 'use');
			expect(current.closeProposal).toHaveBeenCalled();
		});

		it('"Edit this wording" hands the proposal over for editing', () => {
			const { onApply } = renderProposal();

			fireEvent.click(screen.getByTestId('phrasing-edit'));

			expect(onApply).toHaveBeenCalledWith(proposal, 'edit');
		});

		it('"Keep my wording" closes and changes nothing', () => {
			const { current, onApply } = renderProposal();

			fireEvent.click(screen.getByTestId('phrasing-keep'));

			expect(onApply).not.toHaveBeenCalled();
			expect(current.closeProposal).toHaveBeenCalled();
		});
	});

	it('same: says the wording is already clear and keeps the entry point', () => {
		render(<PhrasingHelp model={model({ status: 'same' })} onApply={jest.fn()} />);

		expect(screen.getByTestId('phrasing-same')).toHaveTextContent('phrasing.same');
		expect(screen.getByTestId('phrasing-ask')).toBeEnabled();
	});

	it('error: says the text is unchanged and offers "Try again"', () => {
		const current = model({ status: 'error' });
		render(<PhrasingHelp model={current} onApply={jest.fn()} />);

		expect(screen.getByRole('alert')).toHaveTextContent('phrasing.error');
		fireEvent.click(screen.getByRole('button', { name: 'question.sheet.retry' }));
		expect(current.ask).toHaveBeenCalled();
	});

	it('unavailable: a note, no retry and no entry point', () => {
		render(<PhrasingHelp model={model({ status: 'unavailable' })} onApply={jest.fn()} />);

		expect(screen.getByTestId('phrasing-unavailable')).toHaveTextContent('phrasing.unavailable');
		expect(screen.queryByRole('button')).not.toBeInTheDocument();
	});
});
