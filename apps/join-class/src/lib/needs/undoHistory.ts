import { NEEDS_UNDO_MAX_STEPS } from '@freedi/shared-types';

/**
 * Pure: the steps a text box can go back. Typing that goes on without a pause is one step, a
 * big change (a selection deleted, a paste) is a step of its own, and so is the turn from
 * writing to erasing, so what was erased comes back whole.
 */

/** Typing that paused this long starts a new step. */
export const UNDO_PAUSE_MS = 1_500;
/** One step never holds more typing than this. */
export const UNDO_STEP_MAX_MS = 8_000;
/** This many characters gone or added at once are a step of their own. */
export const UNDO_BIG_CHANGE_CHARS = 8;

export interface UndoLog {
	/** Earlier texts, oldest first. */
	past: readonly string[];
	/** The step being typed, while more typing may join it. */
	open: { since: number; at: number; grows: boolean } | null;
}

export interface Edit {
	before: string;
	after: string;
	now: number;
	/** The keyboard's own undo or redo made this change. */
	isNative?: boolean;
}

export const undoLogOf = (past: readonly string[] = []): UndoLog => ({ past, open: null });

/** How many characters one change took out and put in. */
function changeOf(before: string, after: string): { removed: number; added: number } {
	const shorter = Math.min(before.length, after.length);
	let start = 0;
	while (start < shorter && before[start] === after[start]) start++;
	let end = 0;
	while (
		end < shorter - start &&
		before[before.length - 1 - end] === after[after.length - 1 - end]
	) {
		end++;
	}

	return { removed: before.length - start - end, added: after.length - start - end };
}

export function noteEdit(log: UndoLog, { before, after, now, isNative }: Edit): UndoLog {
	if (before === after) return log;
	const { past, open } = log;
	// The keyboard's undo makes no step of ours: pressing our button would only redo it.
	if (isNative) return undoLogOf(past[past.length - 1] === after ? past.slice(0, -1) : past);

	const { removed, added } = changeOf(before, after);
	const grows = added >= removed;
	const isBig = Math.max(removed, added) >= UNDO_BIG_CHANGE_CHARS;
	const joins =
		open !== null &&
		!isBig &&
		open.grows === grows &&
		now - open.at < UNDO_PAUSE_MS &&
		now - open.since < UNDO_STEP_MAX_MS;
	if (joins) return { past, open: { ...open, at: now } };

	return {
		past: past[past.length - 1] === before ? past : [...past, before].slice(-NEEDS_UNDO_MAX_STEPS),
		open: isBig ? null : { since: now, at: now, grows },
	};
}

export const canUndo = ({ past }: UndoLog, current: string): boolean =>
	past.some((text) => text !== current);

/** One step back, or null when there is none. */
export function undo({ past }: UndoLog, current: string): { text: string; log: UndoLog } | null {
	const left = [...past];
	let text = left.pop();
	while (text === current) text = left.pop();

	return text === undefined ? null : { text, log: undoLogOf(left) };
}
