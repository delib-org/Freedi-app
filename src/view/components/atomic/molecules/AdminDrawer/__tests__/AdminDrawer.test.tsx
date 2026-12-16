import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { Hand } from 'lucide-react';
import AdminDrawer from '../AdminDrawer';
import { DrawerGroup, DrawerSetting, DrawerSwitch } from '../DrawerParts';
import { HANDLE_HEIGHT_PX, clampHandleY } from '../useDraggableHandle';

jest.mock('@/controllers/hooks/useTranslation', () => ({
	useTranslation: () => ({ t: (text: string) => text, dir: 'rtl' }),
}));

function renderDrawer() {
	return render(
		<AdminDrawer id="test-drawer" title="Answer settings" handleStorageKey="test_handle_y">
			<DrawerGroup title="Responding" icon={Hand}>
				<DrawerSetting label="Rating scale">
					{(labelId) => <p id="ctl" aria-labelledby={labelId} />}
				</DrawerSetting>
			</DrawerGroup>
		</AdminDrawer>,
	);
}

describe('AdminDrawer', () => {
	beforeEach(() => localStorage.clear());

	it('names the handle and the panel with the same title', () => {
		renderDrawer();

		const handle = screen.getByRole('button', { name: 'Answer settings' });
		expect(handle).toHaveAttribute('aria-controls', 'test-drawer');
		fireEvent.click(handle);
		expect(screen.getByRole('heading', { level: 2, name: 'Answer settings' })).toBeInTheDocument();
	});

	it('closes from the backdrop', () => {
		const { container } = renderDrawer();
		const handle = screen.getByRole('button', { name: 'Answer settings' });

		fireEvent.click(handle);
		fireEvent.click(container.querySelector('.admin-drawer__backdrop') as HTMLElement);

		expect(handle).toHaveAttribute('aria-expanded', 'false');
	});

	it('moves focus to the close button on open and back to the handle on Escape', () => {
		renderDrawer();
		const handle = screen.getByRole('button', { name: 'Answer settings' });

		fireEvent.click(handle);
		expect(screen.getByRole('button', { name: 'Close' })).toHaveFocus();

		fireEvent.keyDown(window, { key: 'Escape' });
		expect(handle).toHaveFocus();
	});

	it('marks the right-to-left layout on the root', () => {
		const { container } = renderDrawer();

		expect(container.firstChild).toHaveClass('admin-drawer--rtl');
	});

	it('starts the handle where the host last dragged it', () => {
		localStorage.setItem('test_handle_y', '120');
		renderDrawer();

		expect(screen.getByRole('button', { name: 'Answer settings' })).toHaveStyle({ top: '120px' });
	});

	it('labels a setting’s control with the setting’s visible name', () => {
		renderDrawer();
		fireEvent.click(screen.getByRole('button', { name: 'Answer settings' }));

		const name = screen.getByRole('heading', { level: 4, name: 'Rating scale' });
		expect(document.getElementById('ctl')).toHaveAttribute('aria-labelledby', name.id);
	});
});

describe('DrawerSwitch', () => {
	it('is a named switch that reports the opposite state', () => {
		const onChange = jest.fn();
		render(
			<DrawerSwitch label="Participants can add answers" checked={false} onChange={onChange} />,
		);

		fireEvent.click(screen.getByRole('switch', { name: 'Participants can add answers' }));

		expect(onChange).toHaveBeenCalledWith(true);
	});
});

describe('clampHandleY', () => {
	it('keeps the handle on screen', () => {
		expect(clampHandleY(-30, 800)).toBe(0);
		expect(clampHandleY(5000, 800)).toBe(800 - HANDLE_HEIGHT_PX);
		expect(clampHandleY(200, 800)).toBe(200);
	});
});
