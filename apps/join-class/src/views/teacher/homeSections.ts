import m from 'mithril';
import { ALL_GAMES_PATH } from '@/lib/allGames';
import { t } from '@/lib/i18n';
import { classPathOf } from '@/lib/lessonLinks';
import type { ClassLessonEntry } from '@/lib/joinSubscriptions';
import { FILTER_NO_CLASS, type PlanRow } from '@/lib/planTree';
import {
	classGroups,
	hasRealClass,
	isCurrent,
	type ClassGroup,
	type HomeGames,
} from '@/lib/teacherHomeLists';
import { canOpenClasses, deskClasses, renderNewClassButton, renderNewClassForm } from './ClassDesk';
import { classCardsOf } from './classDeskLogic';
import { iconLabel } from './ConsoleIcon';
import { renderLessonRow } from './LessonRow';
import { isPlayable } from './planRowFacts';
import { gamesOfPlan } from './planGamesCache';
import { renderStartCard } from './StartCard';
import { PLANNING_PATH } from './TeacherDoors';

/**
 * The lists of the teacher's home (docs/ia/join-class-start-from-plan.md): the game plans to start
 * from as cards, the games as rows, and the classes as pills. Each is a section with a real heading, drawn only when it has
 * something to show; a card or a pill is one link, with the card's other actions above it.
 */

/** At most this many plans on the home; the rest are in "תכנון משחק". */
export const START_PLANS_MAX = 6;

/** The ready plans first; the order inside each part is kept. */
export function startOrder(rows: readonly PlanRow[]): PlanRow[] {
	const unfinished = (row: PlanRow): boolean =>
		isPlayable(row.title, gamesOfPlan(row.planId)) === false;

	return [...rows.filter((row) => !unfinished(row)), ...rows.filter(unfinished)];
}

/** "מתחילים משחק חדש": what she planned, each with the one button that starts it. */
export function renderStartPlans(rows: readonly PlanRow[], classId?: string): m.Vnode {
	return m('section.teacher-home__start', { 'aria-labelledby': 'start-title' }, [
		m('.teacher-home__section-head', [
			m('h2.teacher-home__section-title', { id: 'start-title' }, t('teacher.home.start')),
			m('.teacher-home__section-links', [
				rows.length > START_PLANS_MAX
					? m(
							m.route.Link,
							{ class: 'btn btn--tertiary', href: PLANNING_PATH, 'data-action': 'all-plans' },
							t('teacher.home.all_plans', { n: rows.length }),
						)
					: null,
				m(
					m.route.Link,
					{
						class: 'btn btn--tertiary btn--icon',
						href: `${PLANNING_PATH}?new=1`,
						'data-action': 'go-planning',
					},
					iconLabel('plus', t('classPlan.new')),
				),
			]),
		]),
		m(
			'ul.plan-rows.start-plans',
			startOrder(rows)
				.slice(0, START_PLANS_MAX)
				.map((row) => renderStartCard(row, gamesOfPlan(row.planId), classId)),
		),
	]);
}

/** The rows of the home's games, with the way to all of them (`total`) when some are not here. */
export function renderGames(
	games: HomeGames<ClassLessonEntry>,
	now: number,
	total: number,
): m.Children {
	if (games.cards.length === 0 && games.banner === null) return null;
	const hidden = total - games.cards.length - (games.banner ? 1 : 0);

	return m('section.teacher-home__games-list', { 'aria-labelledby': 'recent-title' }, [
		m('.teacher-home__section-head', [
			m('h2.teacher-home__section-title', { id: 'recent-title' }, t('teacher.home.recent')),
			hidden > 0
				? m(
						m.route.Link,
						{ class: 'btn btn--tertiary', href: ALL_GAMES_PATH, 'data-action': 'all-games' },
						t('teacher.home.all', { n: total }),
					)
				: null,
		]),
		games.cards.length > 0
			? m(
					'ul.teacher-home__list.lesson-list',
					games.cards.map((l) => {
						const current = isCurrent(l, now);

						return renderLessonRow(l, { current, marker: current ? 'open-now' : 'recent' });
					}),
				)
			: m('p.teacher-home__empty', t('teacher.home.no_more')),
	]);
}

function gamesCount(count: number): string {
	if (count === 0) return '';

	return count === 1 ? t('teacher.home.games_one') : t('teacher.home.games', { n: count });
}

function renderClassPill(group: ClassGroup): m.Vnode {
	const name = group.id === FILTER_NO_CLASS ? t('teacher.lesson.class_none') : group.name;

	return m('li.teacher-home__class', { key: group.id, 'data-class-card': group.id }, [
		m(
			m.route.Link,
			{
				class: 'teacher-home__class-link',
				href: classPathOf(group.id),
				'data-action': 'class-open',
			},
			[
				m('bdi.teacher-home__class-name', { dir: 'auto' }, name),
				group.count > 0
					? m('span.teacher-home__class-summary', ` · ${gamesCount(group.count)}`)
					: null,
			],
		),
	]);
}

/**
 * Shown once a game was held with a real class ("no class" alone would repeat the games), or
 * when she may open classes: then every school class has a pill, played or not, and the
 * heading carries "כיתה חדשה" (docs/ia/join-class-teacher-home.md 16).
 */
export function renderClasses(listed: readonly ClassLessonEntry[]): m.Children {
	const groups = classCardsOf(classGroups(listed), deskClasses());
	if (!hasRealClass(groups) && !canOpenClasses()) return null;

	return m('section.teacher-home__classes', { 'aria-labelledby': 'classes-title' }, [
		m('.teacher-home__classes-row', [
			m('h2.teacher-home__section-title', { id: 'classes-title' }, t('teacher.home.classes')),
			hasRealClass(groups) ? m('ul.teacher-home__class-list', groups.map(renderClassPill)) : null,
			renderNewClassButton(),
		]),
		renderNewClassForm(),
	]);
}
