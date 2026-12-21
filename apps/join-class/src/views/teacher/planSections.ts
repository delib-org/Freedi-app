import m from 'mithril';
import { CLASS_GAME_KIND } from '@freedi/shared-types';
import { t } from '@/lib/i18n';
import { gamePathOf } from '@/lib/lessonLinks';
import type { GameSection, PlanRow } from '@/lib/planTree';
import { renderArchive } from './ArchiveControl';
import { ClassForm, isClassFormOpen, openClassForm } from './ClassForm';
import { iconLabel } from './ConsoleIcon';
import { renderLessonRow } from './LessonRow';
import { kindOf, PLAN_KIND } from './planKinds';
import { planStateOf } from './planReadinessView';
import { PlanStateLine } from './PlanStateLine';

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
/** A needs game says whether it is ready, and what is missing (planning IA 7.3). Today's game says nothing. */
function renderGameState(planId: string, planTitle: string, section: GameSection): m.Children {
	const game = section.game;
	if (!game || kindOf(game.snapshot) !== PLAN_KIND.needs) return null;

	return m(PlanStateLine, {
		state: planStateOf(planTitle, game.snapshot),
		planId,
		gameId: section.gameId,
	});
}

function renderGameActions(
	planId: string,
	planTitle: string,
	section: GameSection,
	filtered: PlanRow['lessons'],
): m.Children {
	// A needs game without its plan's game doc has nothing to edit: its row below opens the game.
	const isRunOnly =
		!section.game &&
		filtered.some(
			({ link, gameKind }) => link.gameId === section.gameId && gameKind === CLASS_GAME_KIND.needs,
		);
	const questionsPath = section.game
		? gamePathOf(planId, section.gameId)
		: `/t/${section.gameId}/plan`;

	return [
		renderGameState(planId, planTitle, section),
		m('.plan-overview__game-actions', [
			// a game that is only an old lesson has no game doc yet: no "+ lesson" until it has one
			section.game
				? m(
						'button.btn.btn--primary.btn--small.btn--icon',
						{
							type: 'button',
							'data-action': 'new-lesson',
							onclick: () => openClassForm(section.gameId, section.title, planId),
						},
						iconLabel('plus', t('teacher.lesson.new')),
					)
				: null,
			isRunOnly
				? null
				: m(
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
	planTitle: string,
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
		renderGameActions(planId, planTitle, section, filtered),
		renderLessons(lessonsOf(section, filtered)),
	]);
}

/** The only game's actions, under the plan's title; its name only when it says something new. */
export function renderSoloActions(
	planId: string,
	planTitle: string,
	section: GameSection,
	filtered: PlanRow['lessons'],
): m.Vnode {
	return m('.plan-overview__solo', { 'data-game': section.gameId }, [
		renderGameActions(planId, planTitle, section, filtered),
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
