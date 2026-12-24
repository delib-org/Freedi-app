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
	/** The activity the facts are taken from, and how many there are. */
	gameId: string;
	gameCount: number;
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
	const listed = (games ?? []).filter((game) => typeof game.removedAt !== 'number');
	const [first] = listed;
	if (!first) return null;
	const kind = kindOf(first.snapshot);
	const which = { kind, gameId: first.gameId, gameCount: listed.length };
	if (kind !== PLAN_KIND.needs) return { ...which, state: null, totalSeconds: null };

	return {
		...which,
		state: planStateOf(title, first.snapshot),
		totalSeconds: totalSecondsOf(first.snapshot),
	};
}

/** Today's game is ready once its question to solve is written (planBar: no challenge, no play). */
function hasChallenge(game: ClassGame): boolean {
	return game.snapshot.questions.some(
		(question) => question.classRole === 'challenge' && question.text.trim() !== '',
	);
}

/**
 * The game a plan card may start with a class (Trello 40exOw54), or null: a plan with one game that
 * is ready to play. A plan that is not ready shows only "עריכה" (Tal, 2026-12-22: hide, not grey).
 * With several games the plan's own page says which one, so the card offers none.
 */
export function playableGameIdOf(
	title: string,
	games: readonly ClassGame[] | undefined,
): string | null {
	const facts = planFactsOf(title, games);
	if (!facts || facts.gameCount !== 1) return null;
	if (facts.state) return facts.state.ready ? facts.gameId : null;
	const game = (games ?? []).find((g) => g.gameId === facts.gameId);

	return game && hasChallenge(game) ? facts.gameId : null;
}
