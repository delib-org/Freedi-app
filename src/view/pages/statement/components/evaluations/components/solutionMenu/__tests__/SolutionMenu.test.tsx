import React from 'react';
import { render, screen } from '@testing-library/react';
import { Statement, StatementType } from '@freedi/shared-types';
import SolutionMenu from '../SolutionMenu';

jest.mock('lucide-react', () => ({
	ArrowUpRight: () => null,
	FileSignature: () => null,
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
	default: ({ label }: { label: string }) => <button type="button">{label}</button>,
}));

function renderMenu(statement: Partial<Statement>): HTMLElement {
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
			isAdmin={false}
			canToggleHide={false}
			isCardMenuOpen
			setIsCardMenuOpen={() => undefined}
			isEdit={false}
			setIsEdit={() => undefined}
			handleSetOption={() => undefined}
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
