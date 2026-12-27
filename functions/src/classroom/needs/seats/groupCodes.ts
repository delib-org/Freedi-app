import { GROUP_CODE_LENGTH } from '@freedi/shared-types';
import type { ClassTable, Rng } from '@freedi/shared-types';

/**
 * The codes of groups the students open. A group with people has one of its own; a group that
 * everybody left loses it, so an old QR never opens another group. It stays on the table, which
 * only the members and the teacher read, never on the game doc.
 */

const CODE_COUNT = 10 ** GROUP_CODE_LENGTH;

function freshCode(taken: ReadonlySet<string>, rng: Rng): string {
	const start = Math.floor(rng() * CODE_COUNT);
	for (let step = 0; ; step++) {
		const code = String((start + step) % CODE_COUNT).padStart(GROUP_CODE_LENGTH, '0');
		if (!taken.has(code)) return code;
	}
}

/** The same object for a table that needs no change, so that it is not written. */
export function coded(tables: readonly ClassTable[], rng: Rng = Math.random): ClassTable[] {
	const taken = new Set(tables.flatMap(({ groupCode }) => (groupCode ? [groupCode] : [])));

	return tables.map((table) => {
		const needsCode = table.memberUids.length > 0;
		if (needsCode === Boolean(table.groupCode)) return table;
		if (!needsCode) {
			const dead: ClassTable = { ...table };
			delete dead.groupCode;

			return dead;
		}
		const groupCode = freshCode(taken, rng);
		taken.add(groupCode);

		return { ...table, groupCode };
	});
}
