import type { ClassGame } from '@freedi/shared-types';
import { totalSecondsOf } from '@/lib/classroom/needsPlanTime';
import { kindOf, PLAN_KIND, type PlanKind } from './planKinds';
import { planStateOf, type PlanState } from './planReadinessView';

/**
 * What a plan row says besides its name (planning IA 7.3): the kind in words, whether it is ready
 * to play, and how long the game takes. Taken from the plan's first game on the lists: a plan
 * made through "תכנון משחק" has one. Pure.
 */

export interface PlanFacts {
	kind: PlanKind;
	/** The state of a needs game; null for today's game, which has no required field. */
	state: PlanState | null;
	/** Seconds the game takes, for the kinds that plan their steps; null for today's game. */
	totalSeconds: number | null;
}

/** The facts of a plan from its games, or null while the games are not read (or there are none). */
export function planFactsOf(
	title: string,
	games: readonly ClassGame[] | undefined,
): PlanFacts | null {
	const first = games?.find((game) => typeof game.removedAt !== 'number');
	if (!first) return null;
	const kind = kindOf(first.snapshot);
	if (kind !== PLAN_KIND.needs) return { kind, state: null, totalSeconds: null };

	return {
		kind,
		state: planStateOf(title, first.snapshot),
		totalSeconds: totalSecondsOf(first.snapshot),
	};
}
