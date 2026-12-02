import { fireEvent, render, screen } from '@testing-library/react';
import StakeholdersBlock from '../StakeholdersBlock';
import { EMPTY_STAKEHOLDERS_DRAFT } from '../stakeholdersDraft';
import type { StakeholdersBlockModel } from '../useStakeholdersBlock';

jest.mock('@/controllers/hooks/useTranslation', () => ({
	useTranslation: () => ({ t: (key: string) => key }),
}));

function model(overrides: Partial<StakeholdersBlockModel> = {}): StakeholdersBlockModel {
	return {
		canSet: true,
		inherited: { count: undefined, isFromGroup: false },
		draft: EMPTY_STAKEHOLDERS_DRAFT,
		count: undefined,
		toggleChoice: jest.fn(),
		setOverride: jest.fn(),
		setCountText: jest.fn(),
		...overrides,
	};
}

describe('StakeholdersBlock', () => {
	it('renders nothing for someone who does not host the parent', () => {
		render(<StakeholdersBlock model={model({ canSet: false })} />);

		expect(screen.queryByTestId('stakeholders-block')).not.toBeInTheDocument();
	});

	it('nothing above: two choices, none preselected, no number field', () => {
		render(<StakeholdersBlock model={model()} />);

		expect(screen.getByText('ask.stakeholders.lead')).toBeInTheDocument();
		expect(screen.getByText('Optional')).toBeInTheDocument();
		expect(screen.getByTestId('stakeholders-known')).toHaveAttribute('aria-pressed', 'false');
		expect(screen.getByTestId('stakeholders-open')).toHaveAttribute('aria-pressed', 'false');
		expect(screen.queryByTestId('stakeholders-count')).not.toBeInTheDocument();
	});

	it('"A known number" reveals the field under the existing label', () => {
		const current = model({ draft: { ...EMPTY_STAKEHOLDERS_DRAFT, choice: 'known' } });
		render(<StakeholdersBlock model={current} />);

		const field = screen.getByLabelText('Number of stakeholders');
		fireEvent.change(field, { target: { value: '5' } });

		expect(current.setCountText).toHaveBeenCalledWith('5');
		expect(screen.getByText('ask.stakeholders.knownHint')).toBeInTheDocument();
	});

	it('"A wide, open public" shows its helper and no field', () => {
		render(
			<StakeholdersBlock
				model={model({ draft: { ...EMPTY_STAKEHOLDERS_DRAFT, choice: 'open' } })}
			/>,
		);

		expect(screen.getByTestId('stakeholders-open-hint')).toBeInTheDocument();
		expect(screen.queryByTestId('stakeholders-count')).not.toBeInTheDocument();
	});

	it('tapping a choice reports it', () => {
		const current = model();
		render(<StakeholdersBlock model={current} />);

		fireEvent.click(screen.getByTestId('stakeholders-open'));

		expect(current.toggleChoice).toHaveBeenCalledWith('open');
	});

	it('inherited: "Same as the group" is selected and there is no open-public choice', () => {
		const current = model({ inherited: { count: 12, isFromGroup: true } });
		render(<StakeholdersBlock model={current} />);

		expect(screen.getByRole('button', { name: 'people.sameAsGroup' })).toHaveAttribute(
			'aria-pressed',
			'true',
		);
		expect(screen.getByText('people.groupIs')).toBeInTheDocument();
		expect(screen.queryByTestId('stakeholders-open')).not.toBeInTheDocument();
		expect(screen.queryByTestId('stakeholders-count')).not.toBeInTheDocument();

		fireEvent.click(screen.getByRole('button', { name: 'people.changeHere' }));
		expect(current.setOverride).toHaveBeenCalledWith(true);
	});

	it('inherited from a parent question names that source', () => {
		render(<StakeholdersBlock model={model({ inherited: { count: 40, isFromGroup: false } })} />);

		expect(screen.getByText('40 (people.stakeholders.fromParent)')).toBeInTheDocument();
	});

	it('override shows the field with the prefilled value', () => {
		render(
			<StakeholdersBlock
				model={model({
					inherited: { count: 12, isFromGroup: true },
					draft: { choice: null, isOverride: true, countText: '12' },
				})}
			/>,
		);

		expect(screen.getByTestId('stakeholders-count')).toHaveValue(12);
	});
});
