import m from 'mithril';
import { NEEDS_PART } from '@freedi/shared-types';
import { t } from '@/lib/i18n';
import { partAt } from '@/lib/needs/gameState';
import { NeedsFrame } from '../NeedsFrame';
import type { NeedsStepAttrs } from '../stepScreen';
import { Round } from './Round';
import { WriteNeed } from './WriteNeed';

// Lane 2: the explanation's own screen.
function explanation({ game }: NeedsStepAttrs): m.Children {
	return m(
		NeedsFrame,
		{ game },
		m('.needs-card', { 'data-testid': 'needs-explain' }, [
			m('p.needs-card__title', t('needs.explain.title')),
			m('p', t('needs.explain.body')),
			m('p', t('needs.explain.example')),
		]),
	);
}

/** Step 5: need or solution, then the group talks, then each student writes one need. */
export const MyNeed: m.Component<NeedsStepAttrs> = {
	view({ attrs }) {
		const part = partAt(attrs.game)?.key;
		if (part === NEEDS_PART.explain) return explanation(attrs);

		return part === NEEDS_PART.write ? m(WriteNeed, attrs) : m(Round, attrs);
	},
};
