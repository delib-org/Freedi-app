import m from 'mithril';
import { t } from '@/lib/i18n';
import { gamePathOf } from '@/lib/lessonLinks';
import type { GameSection, PlanRow } from '@/lib/planTree';
import { renderArchive } from './ArchiveControl';
import { ClassForm, isClassFormOpen, openClassForm } from './ClassForm';
import { iconLabel } from './ConsoleIcon';
import { renderLessonRow } from './LessonRow';

/**
 * The games of the plan screen (docs/ia/join-class-teacher-home.md 14). A plan with one game
 * shows no game card: its two actions stand under the plan's title and its lessons follow.
 * A plan with two games or more shows one card per game. A lesson row here never repeats the
 * plan or the game: it leads with the class and the extra title.
 */

/** The plan's only game is not drawn as a card of its own. */
export function isFolded(sections: readonly GameSection[], removedHere: number): boolean {
	return sections.length === 1 && removedHere === 0;
}

/** Same name, whatever the spaces and letter case: naming the game again would only repeat the plan. */
export function sameName(a: string, b: string): boolean {
	const clean = (value: string): string => value.trim().replace(/\s+/g, ' ').toLocaleLowerCase();

	return clean(a) === clean(b);
}

function lessonsOf(section: GameSection, filtered: PlanRow['lessons']): PlanRow['lessons'] {
	return filtered.filter((l) => l.link.gameId === section.gameId);
}

/** "+ שיעור עם כיתה" (the one solid button) and "הכנת המשחק", then the form when it is open. */
function renderGameActions(planId: string, section: GameSection): m.Children {
	const questionsPath = section.game
		? gamePathOf(planId, section.gameId)
		: `/t/${section.gameId}/plan`;

	return [
		m('.plan-overview__game-actions', [
			// a game that is only an old lesson has no game doc yet: no "+ lesson" until it has one
			section.game
				? m(
						'button.btn.btn--primary.btn--small.btn--icon',
						{
							type: 'button',
							'data-action': 'new-lesson',
							onclick: () => openClassForm(section.gameId, section.title),
						},
						iconLabel('plus', t('teacher.lesson.new')),
					)
				: null,
			m(
				m.route.Link,
				{
					class: 'btn btn--small btn--icon plan-overview__prepare',
					href: questionsPath,
					'data-action': 'plan',
				},
				iconLabel('listChecks', t('teacher.row.plan')),
			),
		]),
		section.game && isClassFormOpen(section.gameId)
			? m(ClassForm, { planId, gameId: section.gameId })
			: null,
	];
}

function renderLessons(lessons: PlanRow['lessons']): m.Vnode {
	return lessons.length > 0
		? m(
				'ul.teacher-home__list.lesson-list',
				lessons.map((l) => renderLessonRow(l, { withoutWhat: true })),
			)
		: m('p.teacher-home__empty', t('game.no_lessons'));
}

/** One game of several: a card with its name, its archive button, its actions and its lessons. */
export function renderGameCard(
	planId: string,
	section: GameSection,
	filtered: PlanRow['lessons'],
): m.Vnode {
	return m('section.plan-overview__game', { key: section.gameId, 'data-game': section.gameId }, [
		m('.plan-overview__game-head', [
			m('h2.plan-overview__game-title', { dir: 'auto' }, section.title),
			section.game
				? renderArchive({ kind: 'game', planId, gameId: section.gameId }, section.title)
				: null,
		]),
		renderGameActions(planId, section),
		renderLessons(lessonsOf(section, filtered)),
	]);
}

/** The only game's actions, under the plan's title; its name only when it says something new. */
export function renderSoloActions(
	planId: string,
	planTitle: string,
	section: GameSection,
): m.Vnode {
	return m('.plan-overview__solo', { 'data-game': section.gameId }, [
		renderGameActions(planId, section),
		sameName(section.title, planTitle)
			? null
			: m(
					'p.plan-overview__solo-name',
					{ dir: 'auto' },
					t('classPlan.single_game', { name: section.title }),
				),
	]);
}

/** The only game's lessons, straight on the page. */
export function renderSoloLessons(section: GameSection, filtered: PlanRow['lessons']): m.Vnode {
	return m(
		'section.plan-overview__solo-lessons',
		{ 'aria-label': t('teacher.archive.lessons') },
		renderLessons(lessonsOf(section, filtered)),
	);
}
