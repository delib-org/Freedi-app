import { groupGameOf } from '@freedi/shared-types';
import type { ClassNeedsGame, ClassTable } from '@freedi/shared-types';
import { classState } from '@/lib/classroom/classState';
import { serverNow } from '@/lib/classroom/serverClock';
import { needsStore } from './gameListeners';

/**
 * 'ownPace' games: the game as one group's phone draws it. A group whose members all had their
 * turn is a part ahead of the class. Its clock runs to the end of the class's time for that part,
 * so nothing on its screen ends, or jumps, when the class catches up. Older games: the game itself.
 */

const MS_PER_SECOND = 1000;

export function groupView(
	game: ClassNeedsGame,
	table: ClassTable | null | undefined,
	now: number,
): ClassNeedsGame {
	if (!table) return game;
	const at = groupGameOf(game, table, now);
	if (at === game) return game;
	const ahead = game.plan.steps[game.stepIndex].parts.slice(game.partIndex + 1, at.partIndex + 1);
	const aheadMs = ahead.reduce((sum, { seconds }) => sum + seconds * MS_PER_SECOND, 0);
	const { clock } = game;

	return {
		...at,
		clock: { ...clock, endsAt: clock.endsAt + aheadMs, plannedMs: clock.plannedMs + aheadMs },
	};
}

/** The game as this phone's group sees it now, or null before the game is read. */
export function myGroupGame(): ClassNeedsGame | null {
	const { game } = needsStore;

	return game ? groupView(game, classState.table, serverNow()) : null;
}
