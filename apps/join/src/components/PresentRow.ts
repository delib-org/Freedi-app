import m from 'mithril';
import { t } from '@/lib/i18n';

/** "Presentation mode" entry: opens the live wall of new suggestions for the
 *  workspace on this device. Only on facilitated routes (there is a hub). */
export function renderPresentRow(mainId: string): m.Vnode {
	return m('.facilitator-panel__row', [
		m('.facilitator-panel__row-main', [
			m(
				'button.btn.btn--secondary.facilitator-panel__action',
				{
					type: 'button',
					onclick: () => {
						m.route.set(`/m/${mainId}/present`, undefined, { state: { fromApp: true } });
					},
				},
				[
					m('span.facilitator-panel__action-icon', { 'aria-hidden': 'true' }, '📽️'),
					m('span.facilitator-panel__action-label', t('facilitator.action.present')),
				],
			),
		]),
		m('.facilitator-panel__row-help', t('facilitator.action.present.help')),
	]);
}
