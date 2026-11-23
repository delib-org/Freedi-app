import { describe, it, expect, beforeEach, vi } from 'vitest';
import { recordTitleSave, clearTitleHistory, canUndoTitle, canRedoTitle } from '../titleHistory';
import { applyTitleStep } from '../titleStep';

beforeEach(() => {
	clearTitleHistory();
	recordTitleSave('q1', 'A', 'B');
});

describe('applyTitleStep', () => {
	it('writes the previous title when the stored title is the expected one', async () => {
		const writeTitle = vi.fn().mockResolvedValue(undefined);
		const result = await applyTitleStep('q1', 'undo', {
			readTitle: async () => 'B',
			writeTitle,
		});
		expect(result).toBe('saved');
		expect(writeTitle).toHaveBeenCalledWith('q1', 'A');
		expect(canRedoTitle('q1')).toBe(true);
	});

	it('does not write and resets history when someone else renamed it', async () => {
		const writeTitle = vi.fn();
		const result = await applyTitleStep('q1', 'undo', {
			readTitle: async () => 'Z',
			writeTitle,
		});
		expect(result).toBe('conflict');
		expect(writeTitle).not.toHaveBeenCalled();
		expect(canUndoTitle('q1')).toBe(false);
	});

	it('keeps the cursor when the write is refused', async () => {
		await expect(
			applyTitleStep('q1', 'undo', {
				readTitle: async () => 'B',
				writeTitle: async () => {
					throw new Error('denied');
				},
			}),
		).rejects.toThrow('denied');
		expect(canUndoTitle('q1')).toBe(true);
		expect(canRedoTitle('q1')).toBe(false);
	});

	it('reports none when there is no history', async () => {
		clearTitleHistory();
		const result = await applyTitleStep('q1', 'undo', {
			readTitle: async () => 'B',
			writeTitle: vi.fn(),
		});
		expect(result).toBe('none');
	});
});
