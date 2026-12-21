import m from 'mithril';
import { t } from '@/lib/i18n';
import { NeedsFrame } from '../NeedsFrame';
import type { NeedsStepAttrs } from '../stepScreen';

/** Step 2 (S2): send every pair of eyes to the big screen. */
export const Opening: m.Component<NeedsStepAttrs> = {
	view({ attrs }) {
		return m(
			NeedsFrame,
			{ game: attrs.game },
			m('.needs-card', [
				m('p.needs-card__title', t('needs.look_up')),
				m('p.needs-card__body', t('needs.phones_rest')),
			]),
		);
	},
};
