import type { ClassTable } from '../classroomModel';
import { effectiveNow } from './clock';
import type { GameClock } from './clock';
import type { ClassNeedsGame } from './needsGameModel';
import { gameTimeOf } from './pace';

/**
 * Needs game: one student holds the group's pen for a limited time, then it moves to the next.
 * The time is counted on the part's clock, so it stands while the class is stopped. In 'ownPace'
 * games it is counted in game time (pace.ts): a group writes before the class does, and its pen
 * must not jump when the class's part changes.
 */

const MS_PER_SECOND = 1000;

type PenTable = Pick<ClassTable, 'memberUids' | 'writerUid' | 'writerFromMs' | 'writerVisit'>;
type PenGame = Pick<ClassNeedsGame, 'plan' | 'clock' | 'stepEnteredAt' | 'stoppedMs'>;

/** How far the class is into the part, in ms. */
export const partElapsed = (clock: GameClock, now: number): number =>
	Math.max(0, effectiveNow(clock, now) - clock.partStartedAt);

/** What `writerFromMs` is written as when the pen is taken now. */
export const penTimeOf = (game: PenGame, now: number): number =>
	game.plan.rules.ownPace ? gameTimeOf(game, now) : partElapsed(game.clock, now);

/** How long the holder has had the pen. */
function heldMs(game: PenGame, { writerFromMs = 0, writerVisit }: PenTable, now: number): number {
	const elapsed = partElapsed(game.clock, now);
	if (!game.plan.rules.ownPace) {
		// The part started anew since: the time with the pen starts anew too.
		return writerFromMs > elapsed ? elapsed : elapsed - writerFromMs;
	}
	// A pen kept from another visit of a step counts from the start of the part.
	if (writerVisit !== (game.stepEnteredAt ?? 0)) return elapsed;

	return Math.max(0, gameTimeOf(game, now) - writerFromMs);
}

/** What the holder has left, or null when the pen has no limit (nobody holds it, a group of one). */
export function penLeftMs(table: PenTable, game: PenGame, now: number): number | null {
	const { memberUids, writerUid, writerFromMs } = table;
	const { penSeconds = 0 } = game.plan.rules;
	if (!writerUid || writerFromMs === undefined || penSeconds <= 0 || memberUids.length < 2) {
		return null;
	}

	return Math.max(0, penSeconds * MS_PER_SECOND - heldMs(game, table, now));
}

/** Who writes after the holder: the next member in the order of the group, round and round. */
export function nextWriter({ memberUids, writerUid }: PenTable): string | undefined {
	return memberUids[(memberUids.indexOf(writerUid ?? '') + 1) % memberUids.length];
}
