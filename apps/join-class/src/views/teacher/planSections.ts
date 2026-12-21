import m from 'mithril';
import { CLASS_GAME_KIND } from '@freedi/shared-types';
import { t } from '@/lib/i18n';
import { gamePathOf } from '@/lib/lessonLinks';
import type { GameSection, PlanRow } from '@/lib/planTree';
import { renderArchive } from './ArchiveControl';
import { ClassForm } from './ClassForm';
import { isClassFormOpen, openClassForm, type GameToStart } from './classFormState';
import { renderLessonRow } from './LessonRow';
import { kindOf, PLAN_KIND } from './planKinds';
import { planStateOf } from './planReadinessView';
import { PlanStateLine } from './PlanStateLine';

/**
 * The games of the plan screen (docs/ia/join-class-teacher-home.md 14). A plan with one game
 * shows no game card: its start form and the games already played stand straight on the page.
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

/** "עריכה": the way into the editor. A game that is only an old lesson opens that lesson's own questions. */
function renderPrepare(planId: string, section: GameSection, name: string): m.Children {
	const action = t('classPlan.edit');

	return m(
		m.route.Link,
		{
			class: 'btn btn--secondary plan-overview__prepare',
			href: section.game ? gamePathOf(planId, section.gameId) : `/t/${section.gameId}/plan`,
			'data-action': 'plan',
			'aria-label': t('teacher.row.for', { action, name }),
		},
		action,
	);
}

/** A needs game without its plan's game doc has nothing to edit: its row below opens the game. */
function isRunOnly(section: GameSection, lessons: PlanRow['lessons']): boolean {
	return !section.game && lessons.some((l) => l.gameKind === CLASS_GAME_KIND.needs);
}

function startGameOf(planTitle: string, section: GameSection): GameToStart | undefined {
	return section.game ? { title: planTitle, snapshot: section.game.snapshot } : undefined;
}

function renderGameActions(
	planId: string,
	planTitle: string,
	section: GameSection,
	lessons: PlanRow['lessons'],
): m.Children {
	return [
		renderGameState(planId, planTitle, section),
		m('.plan-overview__game-actions', [
			// a game that is only an old lesson has no game doc yet: no start until it has one
			section.game
				? m(
						'button.btn.btn--primary',
						{
							type: 'button',
							'data-action': 'new-lesson',
							onclick: () => openClassForm(section.gameId, section.title, planId),
						},
						t('teacher.lesson.new'),
					)
				: null,
			isRunOnly(section, lessons) ? null : renderPrepare(planId, section, section.title),
		]),
		section.game && isClassFormOpen(section.gameId)
			? m(ClassForm, { planId, gameId: section.gameId, game: startGameOf(planTitle, section) })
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
	const lessons = lessonsOf(section, filtered);

	return m('section.plan-overview__game', { key: section.gameId, 'data-game': section.gameId }, [
		m('.plan-overview__game-head', [
			m('h2.plan-overview__game-title', { dir: 'auto' }, section.title),
			section.game
				? renderArchive({ kind: 'game', planId, gameId: section.gameId }, section.title)
				: null,
		]),
		renderGameActions(planId, planTitle, section, lessons),
		renderLessons(lessons),
	]);
}

/** In the plan's head: "עריכה" of its only game, and that game's name when it says something new. */
export function renderSoloPrepare(
	planId: string,
	planTitle: string,
	section: GameSection,
): m.Children {
	return [
		sameName(section.title, planTitle)
			? null
			: m(
					'p.plan-overview__solo-name',
					{ dir: 'auto' },
					t('classPlan.single_game', { name: section.title }),
				),
		isRunOnly(section, section.lessons)
			? null
			: m('.plan-overview__game-actions', renderPrepare(planId, section, planTitle)),
	];
}

/** "עם איזו כיתה משחקים?" of the plan's only game: a part of the page, always open (board 5). */
export function renderSoloStart(
	planId: string,
	planTitle: string,
	section: GameSection,
): m.Children {
	if (!section.game) return null;

	return m(
		'.plan-overview__start',
		m(ClassForm, {
			planId,
			gameId: section.gameId,
			game: startGameOf(planTitle, section),
			pinned: true,
		}),
	);
}

/** "עם מי כבר שיחקתם": the games already played from it, straight on the page. */
export function renderSoloLessons(
	section: GameSection,
	filtered: PlanRow['lessons'],
	filter: m.Children,
): m.Vnode {
	return m('section.plan-overview__played', { 'aria-labelledby': 'played-title' }, [
		m('h2.plan-overview__played-title', { id: 'played-title' }, t('classPlan.played_with')),
		filter,
		renderLessons(lessonsOf(section, filtered)),
	]);
}
