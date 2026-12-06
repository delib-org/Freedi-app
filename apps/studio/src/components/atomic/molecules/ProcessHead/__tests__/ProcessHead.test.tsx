import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { LanguagesEnum } from '@freedi/shared-i18n';
import { TranslationProvider } from '@freedi/shared-i18n/react';

vi.mock('react-router-dom', () => ({
	Link: ({
		to,
		children,
		className,
		...rest
	}: {
		to: string;
		children: React.ReactNode;
		className?: string;
	}) => (
		<a href={to} className={className} {...rest}>
			{children}
		</a>
	),
}));

import ProcessHead, { type ProcessHeadProps } from '../ProcessHead';

function renderHead(props: Partial<ProcessHeadProps> = {}) {
	return render(
		<TranslationProvider initialLanguage={LanguagesEnum.en} storageKey="test-process-head">
			<ProcessHead
				name="Pool rules"
				goal="Agree on the pool rules before summer"
				status="running"
				backTo="/orgs/o1"
				backLabel="Back to processes"
				{...props}
			/>
		</TranslationProvider>,
	);
}

describe('ProcessHead', () => {
	afterEach(cleanup);

	it('on the process screen: the name is the h1, the goal is shown, the arrow goes to the list', () => {
		renderHead();

		expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Pool rules');
		expect(screen.getByText('Agree on the pool rules before summer')).toBeTruthy();
		expect(screen.getByRole('link', { name: 'Back to processes' }).getAttribute('href')).toBe(
			'/orgs/o1',
		);
	});

	it('on a stage: the name links back to the process and there is no h1', () => {
		renderHead({ variant: 'stage', backTo: '/orgs/o1/processes/p1' });

		expect(screen.queryByRole('heading', { level: 1 })).toBeNull();
		const links = screen.getAllByRole('link');

		expect(links.every((link) => link.getAttribute('href') === '/orgs/o1/processes/p1')).toBe(true);
		expect(links.some((link) => link.textContent === 'Pool rules')).toBe(true);
	});

	it('on a stage: the goal is one line that a tap unfolds over the page', () => {
		const { container } = renderHead({ variant: 'stage' });
		const toggle = screen.getByRole('button', { expanded: false });

		expect(container.querySelector('.process-head__goal-full')).toBeNull();

		fireEvent.click(toggle);
		expect(toggle.getAttribute('aria-expanded')).toBe('true');
		expect(container.querySelector('.process-head__goal-full')?.textContent).toBe(
			'Agree on the pool rules before summer',
		);
		expect(container.querySelector('.process-head--unfolded')).toBeTruthy();

		fireEvent.click(toggle);
		expect(container.querySelector('.process-head__goal-full')).toBeNull();
	});

	it.each([
		['planning', 'tag--process-planning', '○'],
		['running', 'tag--process-running', '●'],
		['goalReached', 'tag--process-goal-reached', '✓'],
		['goalNotReached', 'tag--process-goal-not-reached', '✕'],
	] as const)(
		'shows status %s as a tag with a glyph, never colour alone',
		(status, modifier, glyph) => {
			const { container } = renderHead({ status });
			const tag = container.querySelector('.process-head__status') as HTMLElement;

			expect(tag.classList.contains(modifier)).toBe(true);
			expect(tag.textContent).toContain(glyph);
		},
	);

	it('has no menu without menu items', () => {
		renderHead();

		expect(screen.queryByRole('button', { name: /more actions/i })).toBeNull();
	});

	it('opens the menu, runs an item and closes; Escape also closes it', () => {
		const onSelect = vi.fn();
		renderHead({ menuItems: [{ id: 'end', label: 'End the process', onSelect }] });
		const button = screen.getByRole('button', { name: /more actions/i });

		fireEvent.click(button);
		expect(screen.getByRole('menu')).toBeTruthy();

		fireEvent.keyDown(button, { key: 'Escape' });
		expect(screen.queryByRole('menu')).toBeNull();

		fireEvent.click(button);
		fireEvent.click(screen.getByRole('menuitem', { name: 'End the process' }));
		expect(onSelect).toHaveBeenCalledTimes(1);
		expect(screen.queryByRole('menu')).toBeNull();
	});

	it('offers a manager the goal prompt when there is no goal', () => {
		const onAddGoal = vi.fn();
		const { container } = renderHead({ goal: undefined, onAddGoal });
		const field = container.querySelector('.process-head__goal-field') as HTMLInputElement;
		const form = container.querySelector('form') as HTMLFormElement;

		fireEvent.submit(form);
		expect(onAddGoal).not.toHaveBeenCalled();

		fireEvent.change(field, { target: { value: '  Reach a decision  ' } });
		fireEvent.submit(form);
		expect(onAddGoal).toHaveBeenCalledWith('Reach a decision');
	});

	it('shows a viewer no goal line and no prompt when there is no goal', () => {
		const { container } = renderHead({ goal: undefined });

		expect(container.querySelector('.process-head__goal')).toBeNull();
		expect(container.querySelector('form')).toBeNull();
	});
});
