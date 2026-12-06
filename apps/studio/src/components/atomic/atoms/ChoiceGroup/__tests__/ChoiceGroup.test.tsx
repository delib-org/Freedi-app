import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import ChoiceGroup, { type ChoiceOption } from '../ChoiceGroup';

const OPTIONS: ChoiceOption[] = [
	{ id: 'a', label: 'Collect' },
	{ id: 'b', label: 'Draft' },
	{ id: 'c', label: 'Decide' },
];

describe('ChoiceGroup', () => {
	afterEach(cleanup);

	it('is a radiogroup of wrapping segments with one chosen', () => {
		const { container } = render(
			<ChoiceGroup options={OPTIONS} value="b" onChange={vi.fn()} ariaLabel="Purpose" />,
		);

		expect(screen.getByRole('radiogroup', { name: 'Purpose' })).toBeTruthy();
		expect(container.querySelector('.segmented-control--wrap')).toBeTruthy();
		expect(screen.getByRole('radio', { name: 'Draft' }).getAttribute('aria-checked')).toBe('true');
		expect(screen.getByRole('radio', { name: 'Collect' }).getAttribute('aria-checked')).toBe(
			'false',
		);
	});

	it('chooses on press', () => {
		const onChange = vi.fn();
		render(<ChoiceGroup options={OPTIONS} value="a" onChange={onChange} />);

		fireEvent.click(screen.getByRole('radio', { name: 'Decide' }));

		expect(onChange).toHaveBeenCalledWith('c');
	});

	it('has one tab stop: the chosen one, or the first when none is chosen', () => {
		const { rerender } = render(<ChoiceGroup options={OPTIONS} value="b" onChange={vi.fn()} />);
		const tabIndexes = () => screen.getAllByRole('radio').map((r) => r.getAttribute('tabindex'));

		expect(tabIndexes()).toEqual(['-1', '0', '-1']);

		rerender(<ChoiceGroup options={OPTIONS} value={null} onChange={vi.fn()} />);
		expect(tabIndexes()).toEqual(['0', '-1', '-1']);
	});

	it('moves with the arrow keys, wrapping round, and with Home and End', () => {
		const onChange = vi.fn();
		render(<ChoiceGroup options={OPTIONS} value="c" onChange={onChange} />);
		const last = screen.getByRole('radio', { name: 'Decide' });

		fireEvent.keyDown(last, { key: 'ArrowRight' });
		expect(onChange).toHaveBeenLastCalledWith('a');

		fireEvent.keyDown(last, { key: 'ArrowLeft' });
		expect(onChange).toHaveBeenLastCalledWith('b');

		fireEvent.keyDown(last, { key: 'Home' });
		expect(onChange).toHaveBeenLastCalledWith('a');

		fireEvent.keyDown(screen.getByRole('radio', { name: 'Collect' }), { key: 'End' });
		expect(onChange).toHaveBeenLastCalledWith('c');
	});

	it('skips disabled options with the arrows and cannot choose them', () => {
		const onChange = vi.fn();
		const options: ChoiceOption[] = [
			{ id: 'a', label: 'One' },
			{ id: 'b', label: 'Two', disabled: true },
			{ id: 'c', label: 'Three' },
		];
		render(<ChoiceGroup options={options} value="a" onChange={onChange} />);

		fireEvent.keyDown(screen.getByRole('radio', { name: 'One' }), { key: 'ArrowRight' });
		expect(onChange).toHaveBeenLastCalledWith('c');

		fireEvent.click(screen.getByRole('radio', { name: 'Two' }));
		expect(onChange).toHaveBeenCalledTimes(1);
	});

	it('disables every segment when the group is disabled', () => {
		render(<ChoiceGroup options={OPTIONS} value="a" onChange={vi.fn()} disabled />);

		screen.getAllByRole('radio').forEach((radio) => {
			expect((radio as HTMLButtonElement).disabled).toBe(true);
		});
	});
});
