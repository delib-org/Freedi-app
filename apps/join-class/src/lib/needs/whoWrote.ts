import type { RosterStudent } from '../classroom/consoleHelpers';
import type { RawNeed } from './rawNeeds';

/** Pure: who of the class sent a need. Names only, never what a student wrote. */

export interface WroteView {
	sent: number;
	/** Null while the class list is not read yet. */
	total: number | null;
	/** The names of those who did not send yet. */
	missing: string[];
}

export function whoWrote(
	students: readonly RosterStudent[] | null,
	needs: readonly RawNeed[],
): WroteView {
	if (!students) return { sent: needs.length, total: null, missing: [] };
	const writers = new Set(needs.map(({ need }) => need.uid));
	const missing = students.filter(({ uid }) => !writers.has(uid));

	return {
		sent: students.length - missing.length,
		total: students.length,
		missing: missing.map(({ name }) => name),
	};
}
