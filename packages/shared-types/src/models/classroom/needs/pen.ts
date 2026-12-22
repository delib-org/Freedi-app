import type { ClassTable } from '../classroomModel';
import { effectiveNow } from './clock';
import type { GameClock } from './clock';
import type { GameRules } from './gamePlan';

/**
 * Needs game: one student holds the group's pen for a limited time, then it moves to the next.
 * The time is counted on the part's clock, so it stands while the class is stopped.
 */

const MS_PER_SECOND = 1000;

type PenTable = Pick<ClassTable, 'memberUids' | 'writerUid' | 'writerFromMs'>;

/** How far the class is into the part, in ms. */
export const partElapsed = (clock: GameClock, now: number): number =>
	Math.max(0, effectiveNow(clock, now) - clock.partStartedAt);

/** What the holder has left, or null when the pen has no limit (nobody holds it, a group of one). */
export function penLeftMs(
	{ memberUids, writerUid, writerFromMs }: PenTable,
	{ penSeconds = 0 }: Pick<GameRules, 'penSeconds'>,
	clock: GameClock,
	now: number,
): number | null {
	if (!writerUid || writerFromMs === undefined || penSeconds <= 0 || memberUids.length < 2) {
		return null;
	}
	const elapsed = partElapsed(clock, now);
	// The part started anew since: the time with the pen starts anew too.
	const held = writerFromMs > elapsed ? elapsed : elapsed - writerFromMs;

	return Math.max(0, penSeconds * MS_PER_SECOND - held);
}

/** Who writes after the holder: the next member in the order of the group, round and round. */
export function nextWriter({ memberUids, writerUid }: PenTable): string | undefined {
	return memberUids[(memberUids.indexOf(writerUid ?? '') + 1) % memberUids.length];
}
