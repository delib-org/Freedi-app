import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { LanguagesEnum } from '@freedi/shared-i18n';
import { TranslationProvider } from '@freedi/shared-i18n/react';
import type { StudioOutsideLink } from '@freedi/shared-types';
import OutsideMaterial from '../OutsideMaterial';

const LINK: StudioOutsideLink = {
	id: 'ol_1',
	kind: 'link',
	label: 'Ballot results',
	url: 'https://example.org/results',
	addedBy: 'u',
	addedAt: 1,
};

function renderMaterial(props: Partial<React.ComponentProps<typeof OutsideMaterial>> = {}) {
	const onSave = vi.fn();
	const utils = render(
		<TranslationProvider initialLanguage={LanguagesEnum.en} storageKey="test-outside">
			<OutsideMaterial links={[LINK]} canManage onSave={onSave} {...props} />
		</TranslationProvider>,
	);

	return { onSave, ...utils };
}

describe('OutsideMaterial', () => {
	afterEach(cleanup);

	it('lists a link as an address that opens in a new tab without leaking the opener', () => {
		renderMaterial();
		const link = screen.getByRole('link', { name: /Ballot results/ });

		expect(link.getAttribute('href')).toBe('https://example.org/results');
		expect(link.getAttribute('target')).toBe('_blank');
		expect(link.getAttribute('rel')).toContain('noopener');
	});

	it('adds a link with its label and saves the whole list', () => {
		const { onSave } = renderMaterial();

		fireEvent.click(screen.getByRole('button', { name: /Add a link/ }));
		fireEvent.change(screen.getByLabelText('Link address'), {
			target: { value: 'example.org/minutes' },
		});
		fireEvent.change(screen.getByLabelText('Label'), { target: { value: 'Minutes' } });
		fireEvent.click(screen.getByRole('button', { name: 'Add' }));

		const saved = onSave.mock.calls[0][0] as StudioOutsideLink[];
		expect(saved).toHaveLength(2);
		expect(saved[1]).toMatchObject({
			kind: 'link',
			label: 'Minutes',
			url: 'https://example.org/minutes',
		});
	});

	it('refuses an address that is not http or https, and keeps the form', () => {
		const { onSave } = renderMaterial();

		fireEvent.click(screen.getByRole('button', { name: /Add a link/ }));
		fireEvent.change(screen.getByLabelText('Link address'), {
			target: { value: 'javascript:alert(1)' },
		});
		fireEvent.click(screen.getByRole('button', { name: 'Add' }));

		expect(onSave).not.toHaveBeenCalled();
		expect(screen.getByRole('alert').textContent).toContain('https://');
		expect(screen.getByLabelText('Link address')).toBeTruthy();
	});

	it('removes a link by its id', () => {
		const { onSave } = renderMaterial();

		fireEvent.click(screen.getByRole('button', { name: 'Remove: Ballot results' }));

		expect(onSave).toHaveBeenCalledWith([]);
	});

	it('a viewer reads the links and nothing else', () => {
		renderMaterial({ canManage: false });

		expect(screen.getByRole('link', { name: /Ballot results/ })).toBeTruthy();
		expect(screen.queryByRole('button')).toBeNull();
	});

	it('shows nothing to a viewer when there is no material', () => {
		const { container } = renderMaterial({ canManage: false, links: [] });

		expect(container.textContent).toBe('');
	});
});
