import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { LanguagesEnum } from '@freedi/shared-i18n';
import { TranslationProvider } from '@freedi/shared-i18n/react';
import type { StudioKeyNumber, StudioKeyNumberView } from '@freedi/shared-types';
import StageKeyNumbers from '../StageKeyNumbers';

const LIVE: StudioKeyNumberView[] = [
	{ value: 78, caption: 'Entered', source: 'live', tool: 'join' },
];
const TYPED: StudioKeyNumber[] = [{ id: 'k1', caption: 'Ballots', value: 120 }];

function renderNumbers(props: Partial<React.ComponentProps<typeof StageKeyNumbers>> = {}) {
	const onSaveTyped = vi.fn();
	const utils = render(
		<TranslationProvider initialLanguage={LanguagesEnum.en} storageKey="test-numbers">
			<StageKeyNumbers
				live={LIVE}
				liveLoading={false}
				typed={TYPED}
				canManage
				onSaveTyped={onSaveTyped}
				{...props}
			/>
		</TranslationProvider>,
	);

	return { onSaveTyped, ...utils };
}

describe('StageKeyNumbers', () => {
	afterEach(cleanup);

	it('shows a live number with the tool icon and a typed one with the pencil', () => {
		const { container } = renderNumbers();

		expect(container.querySelector('.key-number--live .fact-icon__glyph')?.textContent).toBe('🤝');
		expect(container.querySelector('.key-number--typed .fact-icon__glyph')?.textContent).toBe('✎');
		expect(container.textContent).toContain('78');
		expect(container.textContent).toContain('120');
		expect(container.textContent).toContain('Ballots');
	});

	it('keeps the live slot, with a dash, while the numbers arrive', () => {
		const { container } = renderNumbers({ live: [], liveLoading: true });

		expect(container.querySelector('.key-number--live')?.getAttribute('aria-busy')).toBe('true');
		expect(container.querySelector('.key-number--live .key-number__value')?.textContent).toBe('–');
	});

	it('saves a typed value on leaving the field, not per keystroke', () => {
		const { onSaveTyped, container } = renderNumbers();

		fireEvent.click(container.querySelector('.key-number--typed .key-number__value') as Element);
		const field = container.querySelector('.key-number__input') as HTMLInputElement;
		fireEvent.change(field, { target: { value: '130' } });
		expect(onSaveTyped).not.toHaveBeenCalled();
		fireEvent.blur(field);

		expect(onSaveTyped).toHaveBeenCalledWith([{ id: 'k1', caption: 'Ballots', value: 130 }]);
	});

	it('adds a typed number from a caption and a value', () => {
		const { onSaveTyped } = renderNumbers();

		fireEvent.click(screen.getByRole('button', { name: /Add a number/ }));
		fireEvent.change(screen.getByLabelText('Caption'), { target: { value: 'Against' } });
		fireEvent.change(screen.getByLabelText('Number'), { target: { value: '31' } });
		fireEvent.click(screen.getByRole('button', { name: 'Add' }));

		const saved = onSaveTyped.mock.calls[0][0] as StudioKeyNumber[];
		expect(saved).toHaveLength(2);
		expect(saved[1]).toMatchObject({ caption: 'Against', value: 31 });
		expect(saved[1].id).not.toBe('k1');
	});

	it('removes a typed number by its own id', () => {
		const { onSaveTyped } = renderNumbers();

		fireEvent.click(screen.getByRole('button', { name: 'Remove: Ballots' }));

		expect(onSaveTyped).toHaveBeenCalledWith([]);
	});

	it('a viewer reads the numbers and cannot edit, add or remove', () => {
		const { container } = renderNumbers({ canManage: false });

		expect(container.querySelector('.key-number--editable')).toBeNull();
		expect(screen.queryByRole('button', { name: /Add a number/ })).toBeNull();
		expect(screen.queryByRole('button', { name: /Remove/ })).toBeNull();
	});

	it('shows nothing at all to a viewer when there is nothing to show', () => {
		const { container } = renderNumbers({ canManage: false, live: [], typed: [] });

		expect(container.textContent).toBe('');
	});

	it('stops offering new numbers at the limit of eight', () => {
		const eight = Array.from({ length: 8 }, (_, i) => ({
			id: `k${i}`,
			caption: `N${i}`,
			value: i,
		}));
		renderNumbers({ typed: eight });

		expect(screen.queryByRole('button', { name: /Add a number/ })).toBeNull();
	});
});
