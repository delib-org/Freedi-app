import { render, screen } from '@testing-library/react';
import CardEvaluationLayout from '../CardEvaluationLayout';

jest.mock('../CardEvaluationLayout.module.scss', () => ({
	__esModule: true,
	default: new Proxy({}, { get: (_target, key: string) => key }),
}));

function renderLayout(compact: boolean): HTMLElement {
	const { container } = render(
		<CardEvaluationLayout
			compact={compact}
			faces={<span data-testid="faces" />}
			results={<span data-testid="results" />}
			hint={<span data-testid="hint" />}
			footerSlot={<span data-testid="slot" />}
		/>,
	);

	return container;
}

describe('CardEvaluationLayout', () => {
	it('puts the host slot between the circles and the chips when compact', () => {
		renderLayout(true);

		const order = ['faces', 'slot', 'results', 'hint'].map((id) => screen.getByTestId(id));
		for (let i = 0; i < order.length - 1; i += 1) {
			expect(
				order[i].compareDocumentPosition(order[i + 1]) & Node.DOCUMENT_POSITION_FOLLOWING,
			).toBeTruthy();
		}
		expect(screen.getByTestId('faces').parentElement).toHaveClass('faces');
	});

	it('leaves the slot to the caller when not compact', () => {
		const container = renderLayout(false);

		expect(screen.queryByTestId('slot')).not.toBeInTheDocument();
		expect(container.firstElementChild).not.toHaveClass('card--compact');
	});

	it('renders no hint wrapper when there is no hint', () => {
		const { container } = render(
			<CardEvaluationLayout faces={<span data-testid="faces" />} hint={false} />,
		);

		expect(container.firstElementChild?.children).toHaveLength(1);
	});
});
