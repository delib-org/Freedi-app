import type { ClassTable } from '@freedi/shared-types';
import { without } from './moveStudent';

/** Pure: in every group, the student of `heldUid` is now the phone of `fromUid` (spec 2.5). */

interface Swap {
	fromUid: string;
	heldUid: string;
	now: number;
}

const swapped = (uids: readonly string[], { fromUid, heldUid }: Swap): string[] => [
	...new Set(uids.map((uid) => (uid === heldUid ? fromUid : uid))),
];

/** Every list and place of a table that names a student. */
function swapUid(table: ClassTable, swap: Swap): ClassTable {
	const { fromUid, heldUid, now } = swap;
	const one = (uid: string): string => (uid === heldUid ? fromUid : uid);
	const next: ClassTable = {
		...table,
		memberUids: swapped(table.memberUids, swap),
		spokenUids: swapped(table.spokenUids ?? [], swap),
		updatedAt: now,
	};
	for (const list of [
		'writtenUids',
		'askedUids',
		'passedAskingUids',
		'passedSpeakingUids',
		'moveOnUids',
	] as const) {
		const uids = table[list];
		if (uids) next[list] = swapped(uids, swap);
	}
	if (table.seatedAt?.[heldUid] !== undefined) {
		const seatedAt = { ...table.seatedAt, [fromUid]: table.seatedAt[heldUid] };
		delete seatedAt[heldUid];
		next.seatedAt = seatedAt;
	}
	if (table.askerUid) next.askerUid = one(table.askerUid);
	if (table.speakerUid) next.speakerUid = one(table.speakerUid);
	if (table.writerUid) next.writerUid = one(table.writerUid);
	if (table.pace) {
		next.pace = { ...table.pace, spokenUids: swapped(table.pace.spokenUids, swap) };
		if (table.pace.speakerUid) next.pace.speakerUid = one(table.pace.speakerUid);
	}

	return next;
}

/** The newcomer leaves a group they were seated in, with their turns there. */
function leave(table: ClassTable, uid: string, now: number): ClassTable {
	const next = without(table, uid, now);
	if (!next.pace) return next;
	const pace = { ...next.pace, spokenUids: next.pace.spokenUids.filter((m) => m !== uid) };
	if (pace.speakerUid === uid) delete pace.speakerUid;

	return { ...next, pace };
}

/**
 * The groups after the return. A held student with no group leaves the newcomer's seat as it
 * is. A table that did not change is the same object.
 */
export function takePlace(tables: readonly ClassTable[], swap: Swap): ClassTable[] {
	const { fromUid, heldUid, now } = swap;
	if (!tables.some(({ memberUids }) => memberUids.includes(heldUid))) return [...tables];

	return tables.map((table) => {
		const cleared = table.memberUids.includes(fromUid) ? leave(table, fromUid, now) : table;

		return cleared.memberUids.includes(heldUid) ? swapUid(cleared, swap) : cleared;
	});
}
