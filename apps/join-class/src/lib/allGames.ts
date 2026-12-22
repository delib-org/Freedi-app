import type { ClassPlan } from '@freedi/shared-types';
import type { ClassLessonEntry } from './joinSubscriptions';
import { FILTER_ALL, classIdOf, isRemoved } from './planTree';

/**
 * "כל המשחקים", `/t?all=1` (docs/ia/join-class-game-planning.md 4, 8): every game ever opened with
 * a class, or without one, that is not in the archive. This list is the one place an old game is
 * sure to be found, so nothing is left out of it: not a game whose plan was archived, not one
 * that never started. The filters live in the address. Pure.
 */

export const GAME_STATE = { waiting: 'waiting', active: 'active', ended: 'ended' } as const;
export type GameState = (typeof GAME_STATE)[keyof typeof GAME_STATE];
export const GAME_STATES: readonly GameState[] = Object.values(GAME_STATE);

export interface GameFilter {
	/** A class id as routes name it, FILTER_NO_CLASS, or FILTER_ALL. */
	classId: string;
	state: GameState | typeof FILTER_ALL;
	text: string;
}

export const NO_FILTER: GameFilter = { classId: FILTER_ALL, state: FILTER_ALL, text: '' };

export function gameStateOf(entry: Pick<ClassLessonEntry, 'status' | 'stepIndex'>): GameState {
	if (entry.status === 'ended') return GAME_STATE.ended;

	return entry.status === 'live' && entry.stepIndex === 0 ? GAME_STATE.waiting : GAME_STATE.active;
}

/** Every game not archived itself, newest first. */
export function everyGame(entries: readonly ClassLessonEntry[]): ClassLessonEntry[] {
	return entries.filter((e) => !isRemoved(e)).sort((a, b) => b.createdAt - a.createdAt);
}

/** The name of the plan a game was played from; an old game stands for itself. */
export function planTitleOf(
	entry: Pick<ClassLessonEntry, 'link' | 'title'>,
	plans: readonly Pick<ClassPlan, 'planId' | 'title'>[],
): string {
	return plans.find((p) => p.planId === entry.link.planId)?.title ?? entry.title;
}

const plain = (text: string): string => text.trim().toLocaleLowerCase();

export function filterGames(
	games: readonly ClassLessonEntry[],
	plans: readonly Pick<ClassPlan, 'planId' | 'title'>[],
	{ classId, state, text }: GameFilter,
): ClassLessonEntry[] {
	const wanted = plain(text);

	return games.filter((game) => {
		if (classId !== FILTER_ALL && classIdOf(game) !== classId) return false;
		if (state !== FILTER_ALL && gameStateOf(game) !== state) return false;
		if (wanted === '') return true;
		const { className, lessonName } = game.link;

		return [planTitleOf(game, plans), game.title, className, lessonName].some((name) =>
			plain(name).includes(wanted),
		);
	});
}

export interface GameMonth {
	key: string;
	/** Any moment in the month, for its name. */
	at: number;
	games: ClassLessonEntry[];
}

/** Groups games already in order by the calendar month they were opened in. */
export function byMonth(games: readonly ClassLessonEntry[]): GameMonth[] {
	const months = new Map<string, GameMonth>();
	for (const game of games) {
		const date = new Date(game.createdAt);
		const key = `${date.getFullYear()}-${date.getMonth() + 1}`;
		const month = months.get(key);
		if (month) month.games.push(game);
		else months.set(key, { key, at: game.createdAt, games: [game] });
	}

	return [...months.values()];
}

export const ALL_GAMES_PATH = '/t?all=1';

export function allGamesPath({ classId, state, text }: GameFilter): string {
	const query = new URLSearchParams({ all: '1' });
	if (classId !== FILTER_ALL) query.set('class', classId);
	if (state !== FILTER_ALL) query.set('state', state);
	if (text.trim() !== '') query.set('q', text.trim());

	return `/t?${query.toString()}`;
}

/** Reads the filters from the address; a state it does not know counts as none. */
export function filterFrom(param: (name: string) => string | undefined): GameFilter {
	const state = GAME_STATES.find((known) => known === param('state')) ?? FILTER_ALL;

	return { classId: param('class') ?? FILTER_ALL, state, text: param('q') ?? '' };
}
