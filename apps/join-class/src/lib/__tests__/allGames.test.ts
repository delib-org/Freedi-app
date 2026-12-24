import { describe, expect, it } from 'vitest';
import type { ClassLessonEntry } from '../joinSubscriptions';
import {
	GAME_STATE,
	NO_FILTER,
	allGamesPath,
	byMonth,
	everyGame,
	filterFrom,
	filterGames,
	gameStateOf,
	planTitleOf,
} from '../allGames';
import { FILTER_NO_CLASS, markPlanless } from '../planTree';

const NOW = new Date(2026, 11, 21, 12).getTime();
const DAY = 24 * 60 * 60 * 1000;

function game(
	id: string,
	over: Omit<Partial<ClassLessonEntry>, 'link'> & { link?: Partial<ClassLessonEntry['link']> } = {},
): ClassLessonEntry {
	const { link, ...rest } = over;

	return {
		id,
		title: 'בריונות',
		openedInClass: NOW,
		status: 'ended',
		stepIndex: 8,
		stepCount: 9,
		createdAt: NOW,
		link: {
			planId: 'p1',
			gameId: 'g1',
			classId: 'c1',
			className: 'ט2',
			lessonName: '',
			extraTitle: '',
			legacy: false,
			...link,
		},
		...rest,
	};
}

const plans = [{ planId: 'p1', title: 'המגרש בהפסקות' }];
const ids = (games: readonly ClassLessonEntry[]): string[] => games.map((g) => g.id);

describe('everyGame', () => {
	it('keeps old games, games that never started, games with no class and games with no plan', () => {
		const list = [
			game('old', { createdAt: NOW - 400 * DAY }),
			game('unstarted', { status: 'live', stepIndex: 0, createdAt: NOW - 90 * DAY }),
			game('noClass', { link: { classId: null, className: '' }, createdAt: NOW - 2 }),
			game('ofArchivedPlan', { link: { planId: 'archived' }, createdAt: NOW - 1 }),
			game('legacy', { link: { planId: 'legacy', legacy: true }, createdAt: NOW }),
		];

		expect(ids(everyGame(list))).toEqual([
			'legacy',
			'ofArchivedPlan',
			'noClass',
			'unstarted',
			'old',
		]);
	});

	it('leaves out only a game that was itself archived (it is in the archive)', () => {
		expect(ids(everyGame([game('a', { removedAt: 5 }), game('b')]))).toEqual(['b']);
	});
});

describe('gameStateOf', () => {
	it('tells not started, active and ended apart', () => {
		expect(gameStateOf({ status: 'live', stepIndex: 0 })).toBe(GAME_STATE.waiting);
		expect(gameStateOf({ status: 'live', stepIndex: 2 })).toBe(GAME_STATE.active);
		expect(gameStateOf({ status: 'paused', stepIndex: 0 })).toBe(GAME_STATE.active);
		expect(gameStateOf({ status: 'open', stepIndex: 8 })).toBe(GAME_STATE.active);
		expect(gameStateOf({ status: 'ended', stepIndex: 8 })).toBe(GAME_STATE.ended);
	});
});

describe('filterGames', () => {
	const list = [
		game('a'),
		game('b', { status: 'live', stepIndex: 3, link: { classId: 'c2', className: 'ח1' } }),
		game('c', { link: { classId: null, className: '', planId: 'gone' } }),
	];

	it('shows all with no filter', () => {
		expect(ids(filterGames(list, plans, NO_FILTER))).toEqual(['a', 'b', 'c']);
	});

	it('narrows by class, by "no class" and by state', () => {
		expect(ids(filterGames(list, plans, { ...NO_FILTER, classId: 'c2' }))).toEqual(['b']);
		expect(ids(filterGames(list, plans, { ...NO_FILTER, classId: FILTER_NO_CLASS }))).toEqual([
			'c',
		]);
		expect(ids(filterGames(list, plans, { ...NO_FILTER, state: 'active' }))).toEqual(['b']);
	});

	it('searches the plan, the game and the class', () => {
		expect(ids(filterGames(list, plans, { ...NO_FILTER, text: ' מגרש ' }))).toEqual(['a', 'b']);
		expect(ids(filterGames(list, plans, { ...NO_FILTER, text: 'ח1' }))).toEqual(['b']);
		expect(filterGames(list, plans, { ...NO_FILTER, text: 'אין כזה' })).toEqual([]);
	});
});

describe('byMonth', () => {
	it('groups games in order by calendar month', () => {
		const list = [
			game('dec', { createdAt: new Date(2026, 11, 3).getTime() }),
			game('dec2', { createdAt: new Date(2026, 11, 1).getTime() }),
			game('last', { createdAt: new Date(2025, 11, 1).getTime() }),
		];

		expect(byMonth(list).map(({ key, games }) => [key, ids(games)])).toEqual([
			['2026-12', ['dec', 'dec2']],
			['2025-12', ['last']],
		]);
	});
});

describe('the address', () => {
	it('keeps the filters, and reads them back', () => {
		const filter = { classId: 'own:ט3', state: GAME_STATE.ended, text: 'מגרש & כדור' };
		const query = new URLSearchParams(allGamesPath(filter).split('?')[1]);

		expect(filterFrom((name) => query.get(name) ?? undefined)).toEqual(filter);
		expect(allGamesPath(NO_FILTER)).toBe('/t?all=1');
	});

	it('takes a state it does not know for none', () => {
		expect(filterFrom((name) => (name === 'state' ? 'x' : undefined))).toEqual(NO_FILTER);
	});
});

describe('the plan of a game', () => {
	it('is named by the plan, or by the game itself when there is none', () => {
		expect(planTitleOf(game('a'), plans)).toBe('המגרש בהפסקות');
		expect(planTitleOf(game('a', { link: { planId: 'x' } }), plans)).toBe('בריונות');
	});

	it('only an old game with no plan doc may become a plan', () => {
		const list = [
			game('old', { link: { planId: 'old', legacy: true } }),
			game('kept', { link: { planId: 'kept', legacy: true } }),
			game('new', { link: { planId: 'deleted' } }),
		];
		const marked = markPlanless(list, [{ planId: 'kept' }]);

		expect(marked.map((g) => g.planless === true)).toEqual([true, false, false]);
	});
});
