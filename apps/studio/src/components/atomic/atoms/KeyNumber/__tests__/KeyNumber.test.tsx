import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { LanguagesEnum } from '@freedi/shared-i18n';
import { TranslationProvider } from '@freedi/shared-i18n/react';
import KeyNumber, { type KeyNumberProps } from '../KeyNumber';

function renderNumber(props: KeyNumberProps) {
	return render(
		<TranslationProvider initialLanguage={LanguagesEnum.en} storageKey="test-key-number">
			<KeyNumber {...props} />
		</TranslationProvider>,
	);
}

describe('KeyNumber', () => {
	afterEach(cleanup);

	it('shows a typed number with its caption and the typed mark', () => {
		const { container } = renderNumber({ value: 78, caption: 'Participants', source: 'typed' });

		expect(container.querySelector('.key-number__value')?.textContent).toBe('78');
		expect(container.textContent).toContain('Participants');
		expect(container.querySelector('.key-number--typed')).toBeTruthy();
		expect(container.querySelector('.fact-icon__glyph')?.textContent).toBe('✎');
	});

	it('shows a live number with the tool icon and a popup name', () => {
		const { container } = renderNumber({
			value: 12,
			caption: 'Rated',
			source: 'live',
			tool: 'massConsensus',
		});

		expect(container.querySelector('.key-number--live')).toBeTruthy();
		expect(container.querySelector('.fact-icon__glyph')?.textContent).toBe('⚡');
		expect(screen.getAllByRole('img')[0].getAttribute('aria-label')).toContain('Updates from');
	});

	it('shows a dash while loading, in the same slot', () => {
		const { container } = renderNumber({
			value: 0,
			caption: 'Rated',
			source: 'live',
			tool: 'massConsensus',
			loading: true,
		});

		expect(container.querySelector('.key-number__value')?.textContent).toBe('–');
		expect(container.querySelector('.key-number--loading')).toBeTruthy();
	});

	it('is plain text when not editable', () => {
		const { container } = renderNumber({ value: 5, caption: 'x', source: 'typed' });

		expect(container.querySelector('button')).toBeNull();
	});

	it('edits a typed number in place and saves on Enter', () => {
		const onChange = vi.fn();
		const { container } = renderNumber({
			value: 5,
			caption: 'Guests',
			source: 'typed',
			editable: true,
			onChange,
		});

		fireEvent.click(container.querySelector('button.key-number__value') as HTMLElement);
		const input = screen.getByRole('spinbutton');
		fireEvent.change(input, { target: { value: '9' } });
		fireEvent.keyDown(input, { key: 'Enter' });

		expect(onChange).toHaveBeenCalledWith(9);
		expect(screen.queryByRole('spinbutton')).toBeNull();
	});

	it('does not save an unchanged, empty or cancelled edit', () => {
		const onChange = vi.fn();
		const { container } = renderNumber({
			value: 5,
			caption: 'Guests',
			source: 'typed',
			editable: true,
			onChange,
		});
		const open = () =>
			fireEvent.click(container.querySelector('button.key-number__value') as HTMLElement);

		open();
		fireEvent.keyDown(screen.getByRole('spinbutton'), { key: 'Enter' });
		open();
		fireEvent.change(screen.getByRole('spinbutton'), { target: { value: '' } });
		fireEvent.blur(screen.getByRole('spinbutton'));
		open();
		fireEvent.change(screen.getByRole('spinbutton'), { target: { value: '8' } });
		fireEvent.keyDown(screen.getByRole('spinbutton'), { key: 'Escape' });

		expect(onChange).not.toHaveBeenCalled();
	});

	it('never lets a live number be edited', () => {
		const { container } = renderNumber({
			value: 5,
			caption: 'Rated',
			source: 'live',
			tool: 'join',
			editable: true,
			onChange: vi.fn(),
		});

		expect(container.querySelector('button')).toBeNull();
	});
});
