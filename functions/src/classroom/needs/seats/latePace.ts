import { paceAfterSeating } from '@freedi/shared-types';
import type { ClassNeedsGame, ClassTable } from '@freedi/shared-types';

/**
 * Pure: a student seated in a group that already went past its round counts as having spoken,
 * in the same write as the seat (pace.ts). A table that nobody joined is the same object.
 */
export function paceOfLatecomers(
	game: ClassNeedsGame,
	before: readonly ClassTable[],
	after: readonly ClassTable[],
	now: number,
): ClassTable[] {
	return after.map((table) => {
		const was = before.find(({ tableId }) => tableId === table.tableId);
		if (!was || was === table) return table;
		const added = table.memberUids.filter((uid) => !was.memberUids.includes(uid));
		let { pace } = table;
		let seen = was;
		for (const uid of added) {
			const next = paceAfterSeating(game, seen, uid, now);
			if (next) pace = next;
			seen = { ...seen, memberUids: [...seen.memberUids, uid], pace: pace ?? seen.pace };
		}

		return pace === table.pace ? table : { ...table, pace };
	});
}
