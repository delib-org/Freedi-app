import m from 'mithril';
import { t } from '@/lib/i18n';
import { editorPlan, renderPlanName } from './editorPlan';
import { sameName } from './homeHelpers';
import { getGamePlanTitle, getTitle } from './planController';
import { getPlanMain, isGameMode } from './planSource';

/**
 * The top of the plan screen: the name of the screen, what is being prepared, one
 * line on what is required, and what edits do. A game says its edits reach new
 * lessons only; a lesson says where it came from and that edits stay in it
 * (docs/ia/join-class-lesson-settings.md 4, join-class-lesson-plan.md 3).
 */

/** Under a lesson's plan: the game it came from, and that edits stay here. The class is on the bar. */
function renderLessonFrom(): m.Children {
	const main = getPlanMain();
	const link = main?.statementSettings?.classLesson;
	// split the line around the name, so an English game name keeps its place in a Hebrew line
	const [before, after = ''] = t('plan.lesson_game', { game: '\u0001' }).split('\u0001');

	return [
		link
			? m('p.plan__help.plan__copied-from', [
					before,
					m('bdi', { dir: 'auto' }, main?.statement ?? ''),
					after,
				])
			: null,
		m('p.plan__help.plan__lesson-only', t('plan.lesson_only')),
	];
}

export function screenTitle(): string {
	return t(isGameMode() ? 'plan.title_game' : 'plan.title_lesson');
}

/** A game's plan by name, with "more" beside it, and the activity's own name when it says something new. */
function renderGameName(): m.Children {
	const activity = getTitle();
	const planTitle = editorPlan()?.title ?? getGamePlanTitle();
	if (planTitle === '') return null;

	return [
		renderPlanName(m('p.plan__lesson', { dir: 'auto' }, planTitle), { addsActivity: true }),
		activity === '' || sameName(activity, planTitle)
			? null
			: m('p.plan__help', { dir: 'auto' }, t('classPlan.single_game', { name: activity })),
	];
}

export function renderPlanHeader(ready: boolean, index: m.Children): m.Vnode {
	return m('header.plan__header', [
		m('h1.plan__title', screenTitle()),
		ready && isGameMode() ? renderGameName() : null,
		ready && !isGameMode() && getTitle() ? m('p.plan__lesson', getTitle()) : null,
		m('p.plan__help', t('plan.help')),
		ready
			? isGameMode()
				? m('p.plan__help.plan__game-note', t('plan.game_note'))
				: renderLessonFrom()
			: null,
		ready ? index : null,
	]);
}
