/**
 * Session-only history of SAVED question titles, one timeline per statement.
 * Undo/redo walk this timeline; the caller saves the returned title to the
 * database so a step is a real edit, not a local display change.
 */

export type TitleStep = 'undo' | 'redo';

interface Timeline {
	titles: string[];
	index: number;
}

const timelines = new Map<string, Timeline>();

/** Remember that `previous` was replaced by `next` (both already trimmed). */
export function recordTitleSave(statementId: string, previous: string, next: string): void {
	const timeline = timelines.get(statementId) ?? { titles: [previous], index: 0 };
	// A new save drops any redo branch.
	timeline.titles = timeline.titles.slice(0, timeline.index + 1);
	timeline.titles.push(next);
	timeline.index = timeline.titles.length - 1;
	timelines.set(statementId, timeline);
}

export function canUndoTitle(statementId: string): boolean {
	const timeline = timelines.get(statementId);

	return !!timeline && timeline.index > 0;
}

export function canRedoTitle(statementId: string): boolean {
	const timeline = timelines.get(statementId);

	return !!timeline && timeline.index < timeline.titles.length - 1;
}

/** Move one step and return the title to save, or null when there is none. */
export function stepTitle(statementId: string, step: TitleStep): string | null {
	const timeline = timelines.get(statementId);
	if (!timeline) return null;
	const target = step === 'undo' ? timeline.index - 1 : timeline.index + 1;
	if (target < 0 || target >= timeline.titles.length) return null;
	timeline.index = target;

	return timeline.titles[target];
}

/** The title this history believes is saved right now, or null with no history. */
export function currentHistoryTitle(statementId: string): string | null {
	const timeline = timelines.get(statementId);

	return timeline ? timeline.titles[timeline.index] : null;
}

/** Forget one question's history (someone else changed the title). */
export function resetTitleHistory(statementId: string): void {
	timelines.delete(statementId);
}

/** Test helper / sign-out reset. */
export function clearTitleHistory(): void {
	timelines.clear();
}
