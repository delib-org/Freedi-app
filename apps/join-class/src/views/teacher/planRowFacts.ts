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

/** A needs game that lacks nothing, or today's game with its question to solve written. */
export function canPlay(title: string, game: ClassGame): boolean {
	const state = planStateOf(title, game.snapshot);

	return state.applies ? state.ready : hasChallenge(game);
}

/**
 * Whether a plan can start a game with a class: one of its activities is ready (with several, the
 * start page asks which). Null until its activities are read.
 */
export function isPlayable(title: string, games: readonly ClassGame[] | undefined): boolean | null {
	if (!games) return null;

	return games.some((game) => typeof game.removedAt !== 'number' && canPlay(title, game));
}
