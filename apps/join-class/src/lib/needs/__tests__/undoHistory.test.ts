import { describe, expect, it } from 'vitest';
import { NEEDS_UNDO_MAX_STEPS } from '@freedi/shared-types';
import {
	UNDO_PAUSE_MS,
	UNDO_STEP_MAX_MS,
	canUndo,
	noteEdit,
	undo,
	undoLogOf,
} from '../undoHistory';
import type { UndoLog } from '../undoHistory';

/** A box that is typed into, a time apart between the changes. */
function box(start = '', past: string[] = []) {
	let now = 0;
	let text = start;
	let log: UndoLog = undoLogOf(past);
	const to = (next: string, after = 100, isNative = false) => {
		now += after;
		log = noteEdit(log, { before: text, after: next, now, isNative });
		text = next;
	};

	return {
		to,
		typed: (words: string, after?: number) => {
			for (const letter of words) to(text + letter, after);
		},
		erased: (count: number) => {
			for (let i = 0; i < count; i++) to(text.slice(0, -1));
		},
		back(): string {
			const back = undo(log, text);
			if (back) {
				text = back.text;
				log = back.log;
			}

			return text;
		},
		can: () => canUndo(log, text),
		past: () => log.past,
	};
}

describe('the steps of a text box', () => {
	it('has nothing to undo before anything changed', () => {
		const one = box('Take turns');
		expect(one.can()).toBe(false);
		expect(one.back()).toBe('Take turns');
	});

	it('takes typing without a pause as one step, and a pause as the start of another', () => {
		const one = box();
		one.typed('Take');
		one.to('Take ', UNDO_PAUSE_MS);
		one.typed('turns');
		expect(one.back()).toBe('Take');
		expect(one.back()).toBe('');
		expect(one.can()).toBe(false);
	});

	it('ends a step that went on for long', () => {
		const one = box();
		one.typed('abcdefghijkl', UNDO_PAUSE_MS - 1);
		expect(one.past().length).toBeGreaterThan(1);
		expect(one.past()[1].length).toBeLessThanOrEqual(UNDO_STEP_MAX_MS / (UNDO_PAUSE_MS - 1) + 1);
	});

	it('brings back whole what was erased letter by letter', () => {
		const one = box();
		one.typed('Take turns');
		one.erased(10);
		expect(one.back()).toBe('Take turns');
	});

	it('makes a big deletion a step of its own, and goes on from an undo', () => {
		const one = box();
		one.typed('Take turns');
		one.to('');
		one.typed('No');
		expect(one.back()).toBe('');
		expect(one.back()).toBe('Take turns');
		one.typed('!');
		expect(one.back()).toBe('Take turns');
		expect(one.back()).toBe('');
	});

	it('goes back to what the holder before erased', () => {
		const one = box('', ['', 'Half a plan']);
		expect(one.can()).toBe(true);
		expect(one.back()).toBe('Half a plan');
	});

	it('leaves the keyboard’s own undo alone', () => {
		const one = box();
		one.typed('Take');
		one.to('Take turns', UNDO_PAUSE_MS);
		one.to('Take', 100, true);
		expect(one.past()).toEqual(['']);
		expect(one.back()).toBe('');
	});

	it('keeps a bounded number of steps', () => {
		const one = box();
		for (let i = 0; i < NEEDS_UNDO_MAX_STEPS + 5; i++) one.to(`text ${i}`, UNDO_PAUSE_MS);
		expect(one.past()).toHaveLength(NEEDS_UNDO_MAX_STEPS);
	});
});
