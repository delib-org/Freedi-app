import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { LanguagesEnum } from '@freedi/shared-i18n';
import { TranslationProvider } from '@freedi/shared-i18n/react';
import { makeStage } from './fixtures';

const stageSave = vi.fn();
vi.mock('@/db/processFunctions', () => ({
	studioProcessStageSave: (...args: unknown[]) => stageSave(...args),
}));

vi.mock('@/utils/logError', () => ({ logError: vi.fn() }));

import { useStageSave } from '../useStageSave';

const wrapper = ({ children }: { children: React.ReactNode }) => (
	<TranslationProvider initialLanguage={LanguagesEnum.en} storageKey="test-save">
		{children}
	</TranslationProvider>
);

function deferred() {
	let resolve: () => void = () => undefined;
	let reject: (e: Error) => void = () => undefined;
	const promise = new Promise<void>((res, rej) => {
		resolve = res;
		reject = rej;
	});

	return { promise, resolve, reject };
}

describe('useStageSave overlay', () => {
	beforeEach(() => {
		stageSave.mockReset();
	});

	it('shows a saved value at once and keeps it when the save succeeds', async () => {
		stageSave.mockResolvedValue({});
		const { result } = renderHook(() => useStageSave('o', 'p', makeStage('s')), { wrapper });

		await act(async () => {
			await result.current.save({ learned: 'A' });
		});

		expect(result.current.view?.learned).toBe('A');
	});

	it('rolls a failed save back and says so', async () => {
		const failing = deferred();
		stageSave.mockReturnValueOnce(failing.promise);
		failing.promise.catch(() => undefined);
		const { result } = renderHook(() => useStageSave('o', 'p', makeStage('s')), { wrapper });

		let done: Promise<boolean> = Promise.resolve(true);
		act(() => {
			done = result.current.save({ learned: 'A' });
		});
		await act(async () => {
			failing.reject(new Error('no'));
			await done;
		});

		expect(result.current.view?.learned).toBeUndefined();
		expect(result.current.error).toBe('Could not save. Try again.');
	});

	it('a failed earlier save does not wipe a later save of the same field', async () => {
		const first = deferred();
		first.promise.catch(() => undefined);
		stageSave.mockReturnValueOnce(first.promise).mockResolvedValueOnce({});
		const { result } = renderHook(() => useStageSave('o', 'p', makeStage('s')), { wrapper });

		let firstDone: Promise<boolean> = Promise.resolve(false);
		act(() => {
			firstDone = result.current.save({ learned: 'A' });
		});
		await act(async () => {
			await result.current.save({ learned: 'B' });
		});
		await act(async () => {
			first.reject(new Error('late failure'));
			await firstDone;
		});

		expect(result.current.view?.learned).toBe('B');
	});

	it('a failed save only undoes its own fields', async () => {
		const first = deferred();
		first.promise.catch(() => undefined);
		stageSave.mockReturnValueOnce(first.promise).mockResolvedValueOnce({});
		const { result } = renderHook(() => useStageSave('o', 'p', makeStage('s')), { wrapper });

		let firstDone: Promise<boolean> = Promise.resolve(false);
		act(() => {
			firstDone = result.current.save({ learned: 'A', purpose: 'draft' });
		});
		await act(async () => {
			await result.current.save({ purpose: 'comment' });
		});
		await act(async () => {
			first.reject(new Error('x'));
			await firstDone;
		});

		expect(result.current.view?.learned).toBeUndefined();
		expect(result.current.view?.purpose).toBe('comment');
	});
});
