import m from 'mithril';
import { iconLabel } from './ConsoleIcon';
import { t } from '@/lib/i18n';
import { flushAll, getNewCards, getTitle, hasAnyError, isFlushing } from './planController';
import { isGameMode } from './planSource';
import { openClassForm } from './ClassForm';

/**
 * The bar at the bottom: "All saved" (fields save on their own; pressing it saves
 * what is still being typed) and "+ Lesson with a class" (a game) / "To the lesson"
 * (a lesson's own screen).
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
				? m(
						'button.btn.btn--secondary.plan__console',
						{
							type: 'button',
							'data-action': 'new-lesson',
							onclick: async () => {
								await flushAll();
								openClassForm(mainId, getTitle());
							},
						},
						iconLabel('plus', t('teacher.lesson.new')),
					)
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
