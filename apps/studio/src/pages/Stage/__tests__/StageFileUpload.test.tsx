import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
import { LanguagesEnum } from '@freedi/shared-i18n';
import { TranslationProvider } from '@freedi/shared-i18n/react';

const uploadBytes = vi.fn();
const getDownloadURL = vi.fn();

vi.mock('firebase/storage', () => ({
	ref: (_storage: unknown, path: string) => ({ fullPath: path }),
	uploadBytes: (...args: unknown[]) => uploadBytes(...args),
	getDownloadURL: (...args: unknown[]) => getDownloadURL(...args),
}));
vi.mock('@/firebase', () => ({ storage: {} }));

import StageFileUpload, { fileProblem, uniqueFileName } from '../StageFileUpload';

function renderUpload() {
	const onSave = vi.fn();
	const { container } = render(
		<TranslationProvider initialLanguage={LanguagesEnum.en} storageKey="test-upload">
			<StageFileUpload orgId="org-1" processId="proc-1" links={[]} onSave={onSave} />
		</TranslationProvider>,
	);

	return { onSave, input: container.querySelector('input[type="file"]') as HTMLInputElement };
}

describe('StageFileUpload', () => {
	beforeEach(() => {
		uploadBytes.mockReset().mockResolvedValue({});
		getDownloadURL.mockReset().mockResolvedValue('https://files.example/minutes.pdf');
	});
	afterEach(cleanup);

	it('uploads under the organization and process, then saves a file entry', async () => {
		const { onSave, input } = renderUpload();
		const file = new File(['x'], 'Minutes 1.pdf', { type: 'application/pdf' });
		fireEvent.change(input, { target: { files: [file] } });

		await waitFor(() => expect(onSave).toHaveBeenCalled());
		const saved = onSave.mock.calls[0][0] as { kind: string; storagePath: string; url: string }[];
		expect(saved[0]).toMatchObject({ kind: 'file', url: 'https://files.example/minutes.pdf' });
		expect(saved[0].storagePath).toMatch(
			/^studioProcesses\/org-1\/proc-1\/\d+-[a-z0-9]+-Minutes_1\.pdf$/,
		);
	});

	it('refuses a page that could run script, and a file over 20 MB, before uploading', () => {
		expect(fileProblem({ name: 'a.html', size: 10 })).toBe('refusedType');
		expect(fileProblem({ name: 'a.SVG', size: 10 })).toBe('refusedType');
		expect(fileProblem({ name: 'a.pdf', size: 20 * 1024 * 1024 })).toBe('tooBig');
		expect(fileProblem({ name: 'a.pdf', size: 1024 })).toBeNull();

		const { input, onSave } = renderUpload();
		fireEvent.change(input, { target: { files: [new File(['x'], 'page.html')] } });

		expect(screen.getByRole('alert').textContent).toContain('not allowed');
		expect(uploadBytes).not.toHaveBeenCalled();
		expect(onSave).not.toHaveBeenCalled();
	});

	it('says so plainly when the upload fails', async () => {
		uploadBytes.mockRejectedValue(new Error('network'));
		const { input, onSave } = renderUpload();
		fireEvent.change(input, { target: { files: [new File(['x'], 'a.pdf')] } });

		expect((await screen.findByRole('alert')).textContent).toContain('not uploaded');
		expect(onSave).not.toHaveBeenCalled();
	});

	it('gives every upload a name of its own, in any script', () => {
		expect(uniqueFileName('פרוטוקול 1.pdf', 5, 'ab')).toBe('5-ab-פרוטוקול_1.pdf');
		expect(uniqueFileName('...', 5, 'ab')).toBe('5-ab-...');
	});
});
