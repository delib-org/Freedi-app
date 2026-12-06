import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, fireEvent, cleanup, act } from '@testing-library/react';
import FactIcon from '../FactIcon';

describe('FactIcon', () => {
	beforeEach(() => {
		vi.useFakeTimers();
	});

	afterEach(() => {
		cleanup();
		vi.useRealTimers();
	});

	it('is named by its label and focusable, with no popup at rest', () => {
		render(<FactIcon glyph="✍" label="Document · Sign" />);
		const icon = screen.getByRole('img', { name: 'Document · Sign' });

		expect(icon.getAttribute('tabindex')).toBe('0');
		expect(screen.queryByRole('tooltip')).toBeNull();
	});

	it('opens on hover after a short delay, not at once', () => {
		render(<FactIcon glyph="✍" label="Document · Sign" />);
		const icon = screen.getByRole('img');

		fireEvent.mouseEnter(icon);
		expect(screen.queryByRole('tooltip')).toBeNull();

		act(() => {
			vi.advanceTimersByTime(130);
		});
		expect(screen.getByRole('tooltip').textContent).toContain('Document · Sign');

		fireEvent.mouseLeave(icon);
		expect(screen.queryByRole('tooltip')).toBeNull();
	});

	it('does not open when the pointer leaves before the delay', () => {
		render(<FactIcon glyph="✍" label="x" />);
		const icon = screen.getByRole('img');

		fireEvent.mouseEnter(icon);
		fireEvent.mouseLeave(icon);
		act(() => {
			vi.advanceTimersByTime(500);
		});

		expect(screen.queryByRole('tooltip')).toBeNull();
	});

	it('opens on keyboard focus and closes on Escape', () => {
		render(<FactIcon glyph="✍" label="x" />);
		const icon = screen.getByRole('img');

		fireEvent.focus(icon);
		expect(screen.getByRole('tooltip')).toBeTruthy();

		fireEvent.keyDown(icon, { key: 'Escape' });
		expect(screen.queryByRole('tooltip')).toBeNull();
	});

	it('opens on a long touch press and not on a short one', () => {
		render(<FactIcon glyph="✍" label="x" />);
		const icon = screen.getByRole('img');

		fireEvent.pointerDown(icon, { pointerType: 'touch' });
		fireEvent.pointerUp(icon, { pointerType: 'touch' });
		act(() => {
			vi.advanceTimersByTime(1000);
		});
		expect(screen.queryByRole('tooltip')).toBeNull();

		fireEvent.pointerDown(icon, { pointerType: 'touch' });
		act(() => {
			vi.advanceTimersByTime(600);
		});
		expect(screen.getByRole('tooltip')).toBeTruthy();
	});

	it('shows a count only above one', () => {
		const { container, rerender } = render(<FactIcon glyph="▦" label="x" count={1} />);
		expect(container.querySelector('.fact-icon__count')).toBeNull();

		rerender(<FactIcon glyph="▦" label="x" count={12} />);
		expect(container.querySelector('.fact-icon__count')?.textContent).toBe('×12');
	});

	it('shows richer popup content when given', () => {
		render(<FactIcon glyph="i" label="short" popup={<b>long form</b>} />);
		fireEvent.focus(screen.getByRole('img'));

		expect(screen.getByRole('tooltip').textContent).toContain('long form');
	});
});
