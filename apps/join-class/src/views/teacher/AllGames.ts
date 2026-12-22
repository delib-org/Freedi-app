import m from 'mithril';
import type { ClassPlan } from '@freedi/shared-types';
import {
	GAME_STATES,
	NO_FILTER,
	allGamesPath,
	byMonth,
	everyGame,
	filterFrom,
	filterGames,
	type GameFilter,
	type GameMonth,
} from '@/lib/allGames';
import { getLang, t } from '@/lib/i18n';
import type { ClassLessonEntry } from '@/lib/joinSubscriptions';
import { FILTER_ALL } from '@/lib/planTree';
import { renderLessonRow } from './LessonRow';
import { effectiveClassFilter, renderClassFilter } from './planClassFilter';
import { renderPlanOf } from './planLink';

/**
 * "כל המשחקים", `/t?all=1` (docs/ia/join-class-game-planning.md 4, 8): every game the teacher
 * opened, by month, with a search and pills for the class and the state. The filters are kept in
 * the address, so Back from a game returns to the same list.
 */

export interface AllGamesAttrs {
	lessons: readonly ClassLessonEntry[];
	plans: readonly ClassPlan[];
}

let filter: GameFilter = NO_FILTER;

/** Written in place: a filter is not a step to go back through. */
function setFilter(next: Partial<GameFilter>): void {
	filter = { ...filter, ...next };
	window.history.replaceState(window.history.state, '', allGamesPath(filter));
}

function renderSearch(): m.Vnode {
	return m('input.teacher-home__filter', {
		type: 'search',
		value: filter.text,
		placeholder: t('teacher.all.search'),
		'aria-label': t('teacher.all.search'),
		oninput: (e: Event) => setFilter({ text: (e.target as HTMLInputElement).value }),
	});
}

function renderStates(): m.Vnode {
	return m(
		'.filter-pills',
		{ role: 'group', 'aria-label': t('teacher.all.states') },
		([FILTER_ALL, ...GAME_STATES] as const).map((state) =>
			m(
				'button.filter-pills__choice',
				{
					key: state || 'all',
					type: 'button',
					'aria-pressed': filter.state === state ? 'true' : 'false',
					'data-state-filter': state || 'all',
					onclick: () => setFilter({ state }),
				},
				t(`teacher.all.state.${state || 'all'}`),
			),
		),
	);
}

function monthName(at: number): string {
	return new Date(at).toLocaleDateString(getLang(), { month: 'long', year: 'numeric' });
}

function renderMonth({ key, at, games }: GameMonth, plans: readonly ClassPlan[]): m.Vnode {
	const titleId = `month-${key}`;

	return m('section.all-games__month', { key, 'aria-labelledby': titleId }, [
		m('h2.teacher-home__section-title', { id: titleId }, monthName(at)),
		m(
			'ul.teacher-home__list.lesson-list',
			games.map((game) => renderLessonRow(game, { context: renderPlanOf(game, plans) })),
		),
	]);
}

function renderNothing(): m.Vnode {
	return m('.all-games__none', [
		m('p.teacher-home__empty', t('teacher.all.none')),
		m(
			'button.btn.btn--secondary',
			{ type: 'button', 'data-action': 'clear-filters', onclick: () => setFilter(NO_FILTER) },
			t('teacher.all.clear'),
		),
	]);
}

export const AllGames: m.Component<AllGamesAttrs> = {
	oninit() {
		filter = filterFrom((name) => m.route.param(name));
	},

	view({ attrs: { lessons, plans } }) {
		const every = everyGame(lessons);
		const classId = effectiveClassFilter(every, filter.classId);
		const shown = filterGames(every, plans, { ...filter, classId });

		return m('.all-games', { 'data-testid': 'all-games' }, [
			m('header.page-head', [
				m('.page-head__words', [
					m('h1.teacher-home__title', t('teacher.home.all', { n: every.length })),
				]),
				m(
					m.route.Link,
					{ class: 'btn btn--secondary', href: '/t', 'data-action': 'recent-games' },
					t('teacher.home.only_recent'),
				),
			]),
			every.length > 0
				? m('.all-games__filters', [
						renderSearch(),
						renderStates(),
						renderClassFilter(every, classId, (next) => setFilter({ classId: next })),
					])
				: null,
			m(
				'.visually-hidden',
				{ role: 'status', 'aria-live': 'polite' },
				t('teacher.home.games', { n: shown.length }),
			),
			byMonth(shown).map((month) => renderMonth(month, plans)),
			every.length > 0 && shown.length === 0 ? renderNothing() : null,
		]);
	},
};
