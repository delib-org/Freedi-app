import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { LanguagesEnum } from '@freedi/shared-i18n';
import { TranslationProvider } from '@freedi/shared-i18n/react';
import type { AgoraClass } from '@freedi/shared-types';

const openAgoraClass = vi.fn();

vi.mock('@/db/agoraAdminFunctions', () => ({
	openAgoraClass: (...args: unknown[]) => openAgoraClass(...args),
}));
vi.mock('@/utils/logError', () => ({ logError: vi.fn() }));

import ClassActions from '../sections/ClassActions';
import ArchivedClasses from '../sections/ArchivedClasses';

function show(node: React.ReactNode) {
	return render(
		<TranslationProvider initialLanguage={LanguagesEnum.en} storageKey="test-language">
			{node}
		</TranslationProvider>,
	);
}

describe('admin class management', () => {
	const onChanged = vi.fn();
	const onArchived = vi.fn();

	beforeEach(() => {
		openAgoraClass.mockReset().mockResolvedValue({ classId: 'c1' });
		onChanged.mockReset();
		onArchived.mockReset();
	});
	afterEach(cleanup);

	const actions = () =>
		show(<ClassActions classId="c1" name="9-3" onChanged={onChanged} onArchived={onArchived} />);

	it('renames with the trimmed name and refuses a blank one', async () => {
		actions();
		fireEvent.click(screen.getByRole('button', { name: 'Rename: 9-3' }));
		const input = screen.getByLabelText('Class name');
		fireEvent.change(input, { target: { value: '   ' } });
		expect(screen.getByRole('button', { name: 'Save' }).hasAttribute('disabled')).toBe(true);
		fireEvent.change(input, { target: { value: '  9-4 ' } });
		fireEvent.click(screen.getByRole('button', { name: 'Save' }));
		await waitFor(() =>
			expect(openAgoraClass).toHaveBeenCalledWith(
				expect.objectContaining({ action: 'rename', classId: 'c1', name: '9-4' }),
			),
		);
		await waitFor(() => expect(onChanged).toHaveBeenCalled());
	});

	it('delete asks first, says nothing is lost, then archives', async () => {
		actions();
		fireEvent.click(screen.getByRole('button', { name: 'Delete: 9-3' }));
		expect(screen.getByText(/games and results are kept/)).toBeTruthy();
		expect(openAgoraClass).not.toHaveBeenCalled();
		fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
		await waitFor(() =>
			expect(openAgoraClass).toHaveBeenCalledWith({ action: 'archive', classId: 'c1' }),
		);
		await waitFor(() => expect(onArchived).toHaveBeenCalled());
	});

	it('lists archived classes with a count and restores one', async () => {
		const archived = [{ classId: 'c2', name: '8-1', status: 'archived' }] as AgoraClass[];
		show(<ArchivedClasses classes={archived} onChanged={onChanged} />);
		expect(screen.getByText(/Archived classes \(1\)/)).toBeTruthy();
		fireEvent.click(screen.getByRole('button', { name: 'Restore: 8-1' }));
		await waitFor(() =>
			expect(openAgoraClass).toHaveBeenCalledWith({ action: 'restore', classId: 'c2' }),
		);
		await waitFor(() => expect(onChanged).toHaveBeenCalled());
	});
});
