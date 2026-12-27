import m from 'mithril';
import type { ClassGame } from '@freedi/shared-types';
import { t } from '@/lib/i18n';
import { startPathOf } from '@/lib/lessonLinks';
import { flushAll, getNewCards, getPlan, hasAnyError, isFlushing } from './planController';
import { getGame, isGameMode } from './planSource';
import { isPlanArchived } from './editorPlan';

async function play(game: ClassGame): Promise<void> {
	await flushAll();
	if (!hasAnyError())
		m.route.set(startPathOf(game.planId, { gameId: game.gameId, fromPlanning: true }));
}

function renderPlay(): m.Children {
	const game = getGame();
	const archived = isPlanArchived() || typeof game?.removedAt === 'number';
	if (!game || archived || !getPlan().challenge) return null;

	return m(
		'button.btn.btn--gold.plan__console',
		{ type: 'button', 'data-action': 'play-plan', onclick: () => void play(game) },
		t('teacher.lesson.new'),
	);
}

/**
 * The bar at the bottom: "All saved" (fields save on their own; pressing it saves
 * what is still being typed) and "To the lesson" (a lesson's own screen). A game that
 * has its question to solve ends in "מתחילים משחק", which goes to the start page:
 * the one way from planning to playing.
 */
export function renderPlanBar(mainId: string): m.Vnode {
	const flushing = isFlushing();
	const busy = getNewCards().some((c) => c.creating);
	const failed = hasAnyError();
	// "All saved" only while nothing has failed; after a failed save the button offers to try again
	const label = flushing ? t('plan.saving') : failed ? t('plan.save') : t('plan.saved');

	return m('.plan__bar', { role: 'group', 'aria-label': t('plan.bar.aria') }, [
		m('.plan__bar-inner', [
			m(
				'button.btn.plan__save',
				{
					type: 'button',
					class: failed || flushing ? 'btn--primary' : 'btn--agree plan__save--saved',
					disabled: flushing,
					'aria-busy': flushing || busy ? 'true' : undefined,
					onclick: () => void flushAll(),
				},
				[
					!flushing && !failed ? m('span.plan__save-mark', { 'aria-hidden': 'true' }, '✓ ') : null,
					label,
				],
			),
			isGameMode()
				? renderPlay()
				: m(
						'button.btn.btn--secondary.plan__console',
						{
							type: 'button',
							onclick: async () => {
								await flushAll();
								m.route.set(`/t/${mainId}`);
							},
						},
						t('plan.to_console'),
					),
			failed ? m('span.plan__bar-error', { role: 'alert' }, t('plan.error.save')) : null,
		]),
	]);
}
