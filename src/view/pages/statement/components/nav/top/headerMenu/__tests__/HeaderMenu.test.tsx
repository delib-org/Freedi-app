import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { Screen, Statement } from '@freedi/shared-types';
import HeaderMenu from '../HeaderMenu';

jest.mock('@/assets/icons/addQuestion.svg?react', () => ({
	__esModule: true,
	default: () => null,
}));
jest.mock('@/assets/icons/homeIcon.svg?react', () => ({ __esModule: true, default: () => null }));
jest.mock('@/assets/icons/disconnectIcon.svg?react', () => ({
	__esModule: true,
	default: () => null,
}));
jest.mock('@/assets/icons/follow.svg?react', () => ({ __esModule: true, default: () => null }));
jest.mock('@/assets/icons/invitation.svg?react', () => ({ __esModule: true, default: () => null }));
jest.mock('@/assets/icons/shareIcon.svg?react', () => ({ __esModule: true, default: () => null }));
jest.mock('@/assets/icons/settings.svg?react', () => ({ __esModule: true, default: () => null }));
jest.mock('@/assets/icons/triangle.svg?react', () => ({ __esModule: true, default: () => null }));
jest.mock('@/assets/icons/navMainPageIcon.svg?react', () => ({
	__esModule: true,
	default: () => null,
}));
jest.mock('@/view/components/menu/Menu', () => ({
	__esModule: true,
	default: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
jest.mock('@/view/components/menu/MenuOption', () => ({
	__esModule: true,
	default: ({
		label,
		onOptionClick,
		children,
		'aria-expanded': ariaExpanded,
	}: {
		label: string;
		onOptionClick: () => void;
		children?: React.ReactNode;
		'aria-expanded'?: boolean;
	}) => (
		<button type="button" onClick={onOptionClick} aria-expanded={ariaExpanded}>
			{label}
			{children}
		</button>
	),
}));
jest.mock('@/view/components/changeLanguage/ChangeLanguage', () => ({
	__esModule: true,
	default: ({ isInline }: { isInline?: boolean }) => (
		<div data-testid="languages" data-inline={String(Boolean(isInline))} />
	),
}));
jest.mock('@/view/components/atomic/atoms/LanguagePill/LanguagePill', () => ({
	__esModule: true,
	default: jest
		.requireActual('react')
		.forwardRef(({ onClick }: { onClick: () => void }, ref: React.Ref<HTMLButtonElement>) => (
			<button type="button" ref={ref} onClick={onClick}>
				language
			</button>
		)),
}));

const noop = (): void => undefined;

function renderMenu(
	onNavigateHome?: () => void,
	onAskQuestion?: () => void,
	variant: 'default' | 'tint' = 'default',
	signUrl?: string,
	onNavigateToScreen: (screen: Screen) => void = noop,
): void {
	render(
		<HeaderMenu
			statement={{ statementId: 's1', statementSettings: {} } as Statement}
			isMenuOpen
			setIsMenuOpen={noop}
			headerStyle={{ color: 'black', backgroundColor: 'white' }}
			isAdmin={false}
			currentLanguage="en"
			t={(key) => key}
			onShare={noop}
			onLogout={noop}
			onFollowMe={noop}
			onInvitePanel={noop}
			onNavigateToSettings={noop}
			onNavigateToScreen={onNavigateToScreen}
			onNavigateToClusterMap={noop}
			onNavigateHome={onNavigateHome}
			onAskQuestion={onAskQuestion}
			variant={variant}
			signUrl={signUrl}
		/>,
	);
}

describe('HeaderMenu Home row', () => {
	it('puts Home first and calls onNavigateHome', () => {
		const onNavigateHome = jest.fn();
		renderMenu(onNavigateHome);

		const buttons = screen.getAllByRole('button');
		expect(buttons[0]).toHaveTextContent('Home');
		fireEvent.click(buttons[0]);
		expect(onNavigateHome).toHaveBeenCalledTimes(1);
	});

	it('renders no Home row when onNavigateHome is not given', () => {
		renderMenu();

		expect(screen.queryByText('Home')).toBeNull();
	});
});

describe('HeaderMenu Ask a question row', () => {
	it('puts Ask a question after Home and calls onAskQuestion', () => {
		const onAskQuestion = jest.fn();
		renderMenu(noop, onAskQuestion);

		const buttons = screen.getAllByRole('button');
		expect(buttons[0]).toHaveTextContent('Home');
		expect(buttons[1]).toHaveTextContent('Ask a question');
		fireEvent.click(buttons[1]);
		expect(onAskQuestion).toHaveBeenCalledTimes(1);
	});

	it('renders no Ask a question row when onAskQuestion is not given', () => {
		renderMenu(noop);

		expect(screen.queryByText('Ask a question')).toBeNull();
	});
});

describe('HeaderMenu Open in Sign row', () => {
	it('is the row right after Share when signUrl is given', () => {
		renderMenu(undefined, undefined, 'default', 'https://sign.example/doc/d1');

		const labels = screen.getAllByRole('button').map((button) => button.textContent);
		expect(labels.indexOf('Open in Sign')).toBe(labels.indexOf('Share') + 1);
	});

	it('is absent without signUrl', () => {
		renderMenu();

		expect(screen.queryByText('Open in Sign')).toBeNull();
	});
});

describe('HeaderMenu maps', () => {
	it('folds the maps into one closed row', () => {
		renderMenu();
		expect(screen.getByRole('button', { name: 'Maps' })).toHaveAttribute('aria-expanded', 'false');
		expect(screen.queryByText('Mind map')).toBeNull();
	});

	it('opens all five in place, and a map row still navigates', () => {
		const onNavigateToScreen = jest.fn();
		renderMenu(undefined, undefined, 'default', undefined, onNavigateToScreen);
		fireEvent.click(screen.getByRole('button', { name: 'Maps' }));
		const rows = screen.getByRole('group', { name: 'Maps' }).querySelectorAll('button');
		expect([...rows].map((row) => row.textContent)).toEqual([
			'Agreement Map',
			'Disagreement map',
			'Mind map',
			'Topics map',
			'Questions map',
		]);
		fireEvent.click(screen.getByText('Mind map'));
		expect(onNavigateToScreen).toHaveBeenCalledWith(Screen.mindMap);
	});
});

describe('HeaderMenu language list', () => {
	it('inside the menu, is a labelled row showing the current language by its own name', () => {
		renderMenu(undefined, undefined, 'tint');
		const row = screen.getByRole('button', { name: /^Language/ });
		expect(row).toHaveTextContent('English');
		expect(row).toHaveAttribute('aria-expanded', 'false');
		expect(screen.queryByText('language')).toBeNull();
	});

	it('inside the menu, opens in place so the menu does not cut it off', () => {
		renderMenu(undefined, undefined, 'tint');
		const row = screen.getByRole('button', { name: /^Language/ });
		fireEvent.click(row);
		expect(row).toHaveAttribute('aria-expanded', 'true');
		expect(screen.getByTestId('languages').dataset.inline).toBe('true');
	});

	it('beside the menu, floats as before', () => {
		renderMenu();
		fireEvent.click(screen.getByText('language'));
		expect(screen.getByTestId('languages').dataset.inline).toBe('false');
	});
});
