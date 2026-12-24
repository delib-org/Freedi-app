import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { Statement, StatementType } from '@freedi/shared-types';
import SolutionMenu from '../SolutionMenu';

jest.mock('@/view/components/notifications/AnswerFollowRow', () => ({
	__esModule: true,
	default: () => null,
}));
jest.mock('lucide-react', () => ({
	ArrowUpRight: () => null,
	FileSignature: () => null,
	ImagePlus: () => null,
	RefreshCw: () => null,
	Undo2: () => null,
}));
jest.mock('@/assets/icons/delete.svg?react', () => ({ __esModule: true, default: () => null }));
jest.mock('@/assets/icons/document.svg?react', () => ({ __esModule: true, default: () => null }));
jest.mock('@/assets/icons/editIcon.svg?react', () => ({ __esModule: true, default: () => null }));
jest.mock('@/assets/icons/eye.svg?react', () => ({ __esModule: true, default: () => null }));
jest.mock('@/assets/icons/eyeCross.svg?react', () => ({ __esModule: true, default: () => null }));
jest.mock('@/assets/icons/lightBulbIcon.svg?react', () => ({
	__esModule: true,
	default: () => null,
}));
jest.mock('@/assets/icons/questionIcon.svg?react', () => ({
	__esModule: true,
	default: () => null,
}));
jest.mock('@/assets/icons/networkIcon.svg?react', () => ({
	__esModule: true,
	default: () => null,
}));
jest.mock('@/controllers/db/statements/deleteStatements', () => ({
	deleteStatementFromDB: jest.fn(),
}));
jest.mock('@/controllers/db/statements/setIsDocument', () => ({ toggleIsDocument: jest.fn() }));
jest.mock('@/controllers/db/statements/setStatements', () => ({ toggleStatementHide: jest.fn() }));
jest.mock('@/controllers/db/statements/changeStatementType', () => ({
	changeStatementType: jest.fn(),
}));
jest.mock('@/controllers/hooks/useTranslation', () => ({
	useTranslation: () => ({ t: (key: string) => key }),
}));
jest.mock('@/controllers/statementRouter/useRouteTargets', () => ({
	useRouteTargets: () => [],
}));
jest.mock('react-redux', () => ({
	useSelector: () => ({ uid: 'viewer' }),
}));
jest.mock('@/view/components/statementRouter/RoutePicker/RoutePicker', () => ({
	__esModule: true,
	default: () => null,
}));
jest.mock('@/view/components/menu/Menu', () => ({
	__esModule: true,
	default: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
jest.mock('@/view/components/menu/MenuOption', () => ({
	__esModule: true,
	default: ({ label, onOptionClick }: { label: string; onOptionClick?: () => void }) => (
		<button type="button" onClick={onOptionClick}>
			{label}
		</button>
	),
}));

interface MenuOverrides {
	isAdmin?: boolean;
	onAddImage?: () => void;
	onRegenerateProposal?: () => void;
	onReverseSynthesis?: () => void;
	setIsCardMenuOpen?: (isOpen: boolean) => void;
}

function renderMenu(statement: Partial<Statement>, overrides: MenuOverrides = {}): HTMLElement {
	const { container } = render(
		<SolutionMenu
			statement={
				{
					statementId: 's1',
					statementType: StatementType.option,
					creatorId: 'someone-else',
					...statement,
				} as Statement
			}
			isAuthorized
			isAdmin={overrides.isAdmin ?? false}
			canToggleHide={false}
			isCardMenuOpen
			setIsCardMenuOpen={overrides.setIsCardMenuOpen ?? (() => undefined)}
			isEdit={false}
			setIsEdit={() => undefined}
			handleSetOption={() => undefined}
			onAddImage={overrides.onAddImage}
			onRegenerateProposal={overrides.onRegenerateProposal}
			onReverseSynthesis={overrides.onReverseSynthesis}
		/>,
	);

	return container;
}

describe('SolutionMenu for an ordinary participant', () => {
	it('shows only the Open in Sign row on a document option', () => {
		renderMenu({ isDocument: true });

		const rows = screen.getAllByRole('button');
		expect(rows).toHaveLength(1);
		expect(rows[0]).toHaveTextContent('Open in Sign');
	});

	it('shows no menu on a plain option', () => {
		const container = renderMenu({});

		expect(container).toBeEmptyDOMElement();
	});
});

describe('SolutionMenu Add image row', () => {
	it('lets an admin add an image and closes the menu', () => {
		const onAddImage = jest.fn();
		const setIsCardMenuOpen = jest.fn();
		renderMenu({}, { isAdmin: true, onAddImage, setIsCardMenuOpen });

		fireEvent.click(screen.getByRole('button', { name: 'Add Image' }));

		expect(onAddImage).toHaveBeenCalledTimes(1);
		expect(setIsCardMenuOpen).toHaveBeenCalledWith(false);
	});

	it('has no Add image row without the handler (the answer already has an image)', () => {
		renderMenu({}, { isAdmin: true });

		expect(screen.queryByRole('button', { name: 'Add Image' })).not.toBeInTheDocument();
	});

	it('hides Add image from a non-admin even when a handler is given', () => {
		renderMenu({ isDocument: true }, { isAdmin: false, onAddImage: jest.fn() });

		expect(screen.queryByRole('button', { name: 'Add Image' })).not.toBeInTheDocument();
	});
});

describe('SolutionMenu AI proposal rows', () => {
	it('lets an admin redraft or reverse an AI proposal', () => {
		const onRegenerateProposal = jest.fn();
		const onReverseSynthesis = jest.fn();
		renderMenu({}, { isAdmin: true, onRegenerateProposal, onReverseSynthesis });

		fireEvent.click(screen.getByRole('button', { name: 'Regenerate proposal (admin)' }));
		fireEvent.click(screen.getByRole('button', { name: 'Reverse synthesis (admin)' }));

		expect(onRegenerateProposal).toHaveBeenCalledTimes(1);
		expect(onReverseSynthesis).toHaveBeenCalledTimes(1);
	});

	it('hides both rows from someone who is not an admin', () => {
		renderMenu(
			{ creatorId: 'viewer' },
			{ onRegenerateProposal: jest.fn(), onReverseSynthesis: jest.fn() },
		);

		expect(screen.queryByText('Regenerate proposal (admin)')).not.toBeInTheDocument();
		expect(screen.queryByText('Reverse synthesis (admin)')).not.toBeInTheDocument();
	});
});
