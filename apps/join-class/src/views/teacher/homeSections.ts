import m from 'mithril';
import { t } from '@/lib/i18n';
import { classPathOf } from '@/lib/lessonLinks';
import type { ClassLessonEntry } from '@/lib/joinSubscriptions';
import { FILTER_NO_CLASS } from '@/lib/planTree';
import {
	classGroups,
	hasRealClass,
	isCurrent,
	type ClassGroup,
	type HomeGames,
} from '@/lib/teacherHomeLists';
import { canOpenClasses, deskClasses, renderNewClassButton, renderNewClassForm } from './ClassDesk';
import { classCardsOf } from './classDeskLogic';
import { renderGameCard } from './GameCard';

/**
 * The lists of the teacher's home (docs/ia/join-class-teacher-home.md 4, 12): the games as cards,
 * and the classes as pills. Each is a section with a real heading, drawn only when it has
 * something to show; a card or a pill is one link, with the card's other actions above it.
 */

/** The cards of the home's games, with the way to see all of them. */
export function renderGames(
	games: HomeGames<ClassLessonEntry>,
	now: number,
	toggle: { all: boolean; onToggle: () => void },
): m.Children {
	if (games.cards.length === 0 && games.banner === null) return null;
	const hidden = games.total - games.cards.length - (games.banner ? 1 : 0);

	return m('section.teacher-home__games-list', { 'aria-labelledby': 'recent-title' }, [
		m('.teacher-home__section-head', [
			m('h2.teacher-home__section-title', { id: 'recent-title' }, t('teacher.home.recent')),
			toggle.all || hidden > 0
				? m(
						'button.btn.btn--tertiary',
						{
							type: 'button',
							'data-action': 'all-games',
							'aria-expanded': toggle.all ? 'true' : 'false',
							onclick: toggle.onToggle,
						},
						toggle.all ? t('teacher.home.only_recent') : t('teacher.home.all', { n: games.total }),
					)
				: null,
		]),
		games.cards.length > 0
			? m(
					'ul.game-cards',
					games.cards.map((l) => renderGameCard(l, { current: isCurrent(l, now) })),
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
