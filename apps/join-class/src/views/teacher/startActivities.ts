import type { ClassGame } from '@freedi/shared-types';
import { isRemoved } from '@/lib/planTree';
import { canPlay } from './planRowFacts';

/** Which activity of a plan "מתחילים משחק" starts (docs/ia/join-class-start-from-plan.md). Pure. */

/** The activities a plan offers to play: an archived one is neither shown nor startable. */
export function startableActivities(games: readonly ClassGame[]): ClassGame[] {
	return games.filter((game) => !isRemoved(game));
}

/** The activity chosen when the page opens: the one asked for, else the first that is ready, else the first. */
export function firstActivity(
	planTitle: string,
	activities: readonly ClassGame[],
	askedFor?: string,
): ClassGame | null {
	return (
		activities.find((game) => game.gameId === askedFor) ??
		activities.find((game) => canPlay(planTitle, game)) ??
		activities[0] ??
		null
	);
}
