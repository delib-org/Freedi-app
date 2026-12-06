import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import ChipCheckGroup, { type ChipCheckOption } from '../ChipCheckGroup';

const OPTIONS: ChipCheckOption[] = [
	{ id: 'tables', label: 'Tables' },
	{ id: 'join', label: 'Join' },
	{ id: 'sign', label: 'Sign', lockedReason: 'A pasted link uses this tool' },
];

describe('ChipCheckGroup', () => {
	afterEach(cleanup);

	it('is a group of checkboxes, not a radiogroup', () => {
		render(
			<ChipCheckGroup options={OPTIONS} value={['join']} onChange={vi.fn()} ariaLabel="Tools" />,
		);

		expect(screen.getByRole('group', { name: 'Tools' })).toBeTruthy();
		expect(screen.queryByRole('radiogroup')).toBeNull();
		expect(screen.getAllByRole('checkbox')).toHaveLength(3);
		expect((screen.getByRole('checkbox', { name: 'Join' }) as HTMLInputElement).checked).toBe(true);
		expect((screen.getByRole('checkbox', { name: 'Tables' }) as HTMLInputElement).checked).toBe(
			false,
		);
	});

	it('ticks and clears any number of options', () => {
		const onChange = vi.fn();
		render(<ChipCheckGroup options={OPTIONS} value={['join']} onChange={onChange} />);

		fireEvent.click(screen.getByRole('checkbox', { name: 'Tables' }));
		fireEvent.click(screen.getByRole('checkbox', { name: 'Join' }));

		expect(onChange).toHaveBeenNthCalledWith(1, 'tables', true);
		expect(onChange).toHaveBeenNthCalledWith(2, 'join', false);
	});

	it('keeps a locked option ticked and not clearable, and says why', () => {
		const onChange = vi.fn();
		render(<ChipCheckGroup options={OPTIONS} value={[]} onChange={onChange} />);
		const locked = screen.getByRole('checkbox', { name: /Sign/ }) as HTMLInputElement;

		expect(locked.checked).toBe(true);
		expect(locked.disabled).toBe(true);
		expect(locked.closest('label')?.getAttribute('title')).toBe('A pasted link uses this tool');
		const describedBy = locked.getAttribute('aria-describedby') ?? '';

		expect(document.getElementById(describedBy)?.textContent).toBe('A pasted link uses this tool');
		fireEvent.click(locked);
		expect(onChange).not.toHaveBeenCalled();
	});

	it('disables every option when disabled', () => {
		render(<ChipCheckGroup options={OPTIONS} value={[]} onChange={vi.fn()} disabled />);

		screen
			.getAllByRole('checkbox')
			.forEach((box) => expect((box as HTMLInputElement).disabled).toBe(true));
	});
});
