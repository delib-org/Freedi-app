import m from 'mithril';
import { t } from '@/lib/i18n';
import { getTitle } from './planController';
import { getPlanMain, isGameMode } from './planSource';

/**
 * The top of the plan screen: the name of the screen, what is being prepared, one
 * line on what is required, and what edits do. A game says its edits reach new
 * lessons only; a lesson says where it came from and that edits stay in it
 * (docs/ia/join-class-lesson-settings.md 4, join-class-lesson-plan.md 3).
 */

/** Under a lesson's plan: where it came from ("Game: ... · Class: ...") and that edits stay here. */
function renderLessonFrom(): m.Children {
	const main = getPlanMain();
	const link = main?.statementSettings?.classLesson;
	// the game's name comes first in every language: split the line around both names
	const [before, rest = ''] = t('plan.lesson_from', { game: '\u0001', class: '\u0002' }).split(
		'\u0001',
	);
	const [mid = '', after = ''] = rest.split('\u0002');
	const classLabel = link ? link.className || t('teacher.lesson.class_none') : '';

	return [
		link
			? m('p.plan__help.plan__copied-from', [
					before,
					m('bdi', { dir: 'auto' }, main?.statement ?? ''),
					mid,
					m('bdi', { dir: 'auto' }, classLabel),
					after,
				])
			: null,
		m('p.plan__help.plan__lesson-only', t('plan.lesson_only')),
	];
}

export function screenTitle(): string {
	return t(isGameMode() ? 'plan.title_game' : 'plan.title_lesson');
}

export function renderPlanHeader(ready: boolean, index: m.Children): m.Vnode {
	return m('header.plan__header', [
		m('h1.plan__title', screenTitle()),
		ready && getTitle() ? m('p.plan__lesson', getTitle()) : null,
		m('p.plan__help', t('plan.help')),
		ready
			? isGameMode()
				? m('p.plan__help.plan__game-note', t('plan.game_note'))
				: renderLessonFrom()
			: null,
		ready ? index : null,
	]);
}
