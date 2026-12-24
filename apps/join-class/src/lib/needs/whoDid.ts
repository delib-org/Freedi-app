import type { RosterStudent } from '../classroom/consoleHelpers';

/** Pure: who of the class did the task of the step. Names only, never what a student wrote or picked. */

export interface DoneView {
	done: number;
	/** Null while the class list is not read yet. */
	total: number | null;
	/** The names of those who did not do it yet. */
	missing: string[];
}

export function whoDid(
	students: readonly RosterStudent[] | null,
	doneUids: readonly string[],
): DoneView {
	const uids = new Set(doneUids);
	if (!students) return { done: uids.size, total: null, missing: [] };
	const missing = students.filter(({ uid }) => !uids.has(uid));

	return {
		done: students.length - missing.length,
		total: students.length,
		missing: missing.map(({ name }) => name),
	};
}
