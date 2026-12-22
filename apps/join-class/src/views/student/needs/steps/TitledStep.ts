import m from 'mithril';
import { t } from '@/lib/i18n';
import { NeedsFrame } from '../NeedsFrame';
import type { NeedsStepAttrs } from '../stepScreen';

/** A step with no screen of its own yet: its name and clock, and where to look. */
export const TitledStep: m.Component<NeedsStepAttrs> = {
	view({ attrs }) {
		return m(
			NeedsFrame,
			{ game: attrs.game },
			m('.needs-card', m('p.needs-card__title', t('needs.look_up'))),
		);
	},
};
