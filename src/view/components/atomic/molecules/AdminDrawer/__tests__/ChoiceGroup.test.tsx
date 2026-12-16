import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { Clock, Shuffle } from 'lucide-react';
import ChoiceGroup, { nextChoiceIndex } from '../ChoiceGroup';

type Order = 'random' | 'newest' | 'manual';

const CHOICES = [
	{ value: 'random' as const, label: 'Random', icon: Shuffle },
	{ value: 'newest' as const, label: 'Newest first', icon: Clock },
	{ value: 'manual' as const, label: "Host's order" },
];

function renderGroup(value: Order | null, onChange = jest.fn()) {
	render(
		<ChoiceGroup<Order>
			ariaLabel="Answer order"
			choices={CHOICES}
			value={value}
			onChange={onChange}
		/>,
	);

	return onChange;
}

describe('ChoiceGroup', () => {
	it('names every choice in text and marks the chosen one', () => {
		renderGroup('newest');

		expect(screen.getByRole('radiogroup', { name: 'Answer order' })).toBeInTheDocument();
		expect(screen.getByRole('radio', { name: 'Random' })).toHaveAttribute('aria-checked', 'false');
		expect(screen.getByRole('radio', { name: 'Newest first' })).toHaveAttribute(
			'aria-checked',
			'true',
		);
	});

	it('shows a check on the chosen choice, so the state is not colour alone', () => {
		renderGroup('newest');

		const chosen = screen.getByRole('radio', { name: 'Newest first' });
		expect(chosen).toHaveClass('choice-group__choice--chosen');
		expect(chosen.querySelector('.choice-group__check')).not.toBeNull();
		expect(
			screen.getByRole('radio', { name: 'Random' }).querySelector('.choice-group__check'),
		).toBeNull();
	});

	it('reports the picked value', () => {
		const onChange = renderGroup('newest');

		fireEvent.click(screen.getByRole('radio', { name: 'Random' }));

		expect(onChange).toHaveBeenCalledWith('random');
	});

	it('is one Tab stop, on the chosen choice', () => {
		renderGroup('newest');

		expect(screen.getByRole('radio', { name: 'Newest first' })).toHaveAttribute('tabindex', '0');
		expect(screen.getByRole('radio', { name: 'Random' })).toHaveAttribute('tabindex', '-1');
	});

	it('puts the Tab stop on the first choice when nothing is chosen, and lights none', () => {
		renderGroup(null);

		expect(screen.getByRole('radio', { name: 'Random' })).toHaveAttribute('tabindex', '0');
		screen
			.getAllByRole('radio')
			.forEach((radio) => expect(radio).toHaveAttribute('aria-checked', 'false'));
	});

	it('moves focus with the arrows without picking, so browsing saves nothing', () => {
		const onChange = renderGroup('random');

		const first = screen.getByRole('radio', { name: 'Random' });
		first.focus();
		fireEvent.keyDown(first, { key: 'ArrowDown' });

		expect(screen.getByRole('radio', { name: 'Newest first' })).toHaveFocus();
		expect(onChange).not.toHaveBeenCalled();
	});
});

describe('nextChoiceIndex', () => {
	it('goes forward with down and right, back with up and left, wrapping', () => {
		expect(nextChoiceIndex('ArrowDown', 0, 3, false)).toBe(1);
		expect(nextChoiceIndex('ArrowRight', 2, 3, false)).toBe(0);
		expect(nextChoiceIndex('ArrowUp', 0, 3, false)).toBe(2);
		expect(nextChoiceIndex('ArrowLeft', 1, 3, false)).toBe(0);
	});

	it('flips left and right in right-to-left text, not up and down', () => {
		expect(nextChoiceIndex('ArrowLeft', 0, 3, true)).toBe(1);
		expect(nextChoiceIndex('ArrowRight', 0, 3, true)).toBe(2);
		expect(nextChoiceIndex('ArrowDown', 0, 3, true)).toBe(1);
	});

	it('ignores other keys', () => {
		expect(nextChoiceIndex('Enter', 0, 3, false)).toBeNull();
	});
});
