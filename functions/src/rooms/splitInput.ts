import { Creator } from '@freedi/shared-types';

/** Smallest and largest room a teacher can ask for. */
export const MIN_ROOM_SIZE = 2;
export const MAX_ROOM_SIZE = 100;

/** Most demographic questions a split can scramble by. */
export const MAX_SCRAMBLE_QUESTIONS = 10;

/** Firestore `in` queries take at most this many values. */
export const IN_QUERY_LIMIT = 30;

/** A split lock older than this is treated as left behind by a crashed run. */
export const SPLIT_LOCK_TTL_MS = 60_000;

export function isValidRoomSize(value: unknown): value is number {
	return (
		typeof value === 'number' &&
		Number.isInteger(value) &&
		value >= MIN_ROOM_SIZE &&
		value <= MAX_ROOM_SIZE
	);
}

/** Returns the question ids, or null when the value is not a usable list. */
export function parseScrambleQuestions(value: unknown): string[] | null {
	if (value === undefined || value === null) return [];
	if (!Array.isArray(value) || value.length > MAX_SCRAMBLE_QUESTIONS) return null;
	if (!value.every((v) => typeof v === 'string' && v.length > 0)) return null;

	return Array.from(new Set(value as string[]));
}

/** Drops joined entries without a uid and entries that repeat a uid. */
export function uniqueJoinedMembers(members: readonly Creator[]): Creator[] {
	const seen = new Set<string>();
	const result: Creator[] = [];
	for (const member of members) {
		const uid = member?.uid;
		if (typeof uid !== 'string' || uid.length === 0 || seen.has(uid)) continue;
		seen.add(uid);
		result.push(member);
	}

	return result;
}

/** Highest room number among rooms that do not belong to the excluded settings. */
export function highestRoomNumber(
	rooms: ReadonlyArray<{ settingsId?: string; roomNumber?: number }>,
	excludedSettingsIds: ReadonlySet<string>,
): number {
	let max = 0;
	for (const room of rooms) {
		if (room.settingsId && excludedSettingsIds.has(room.settingsId)) continue;
		const n = room.roomNumber || 0;
		if (n > max) max = n;
	}

	return max;
}
