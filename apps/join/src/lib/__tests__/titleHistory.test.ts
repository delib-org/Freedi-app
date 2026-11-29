import { describe, it, expect, beforeEach } from 'vitest';
import {
	recordTitleSave,
	canUndoTitle,
	canRedoTitle,
	stepTitle,
	clearTitleHistory,
} from '../titleHistory';

beforeEach(() => clearTitleHistory());

describe('titleHistory', () => {
	it('has nothing to undo before any save', () => {
		expect(canUndoTitle('q1')).toBe(false);
		expect(canRedoTitle('q1')).toBe(false);
		expect(stepTitle('q1', 'undo')).toBeNull();
	});

	it('undoes back to the original title and redoes forward', () => {
		recordTitleSave('q1', 'A', 'B');
		recordTitleSave('q1', 'B', 'C');
		expect(stepTitle('q1', 'undo')).toBe('B');
		expect(stepTitle('q1', 'undo')).toBe('A');
		expect(canUndoTitle('q1')).toBe(false);
		expect(stepTitle('q1', 'undo')).toBeNull();
		expect(stepTitle('q1', 'redo')).toBe('B');
		expect(stepTitle('q1', 'redo')).toBe('C');
		expect(canRedoTitle('q1')).toBe(false);
		expect(stepTitle('q1', 'redo')).toBeNull();
	});

	it('drops the redo branch on a new save', () => {
		recordTitleSave('q1', 'A', 'B');
		stepTitle('q1', 'undo');
		recordTitleSave('q1', 'A', 'D');
		expect(canRedoTitle('q1')).toBe(false);
		expect(stepTitle('q1', 'undo')).toBe('A');
	});

	it('keeps separate timelines per statement', () => {
		recordTitleSave('q1', 'A', 'B');
		expect(canUndoTitle('q2')).toBe(false);
	});
});
