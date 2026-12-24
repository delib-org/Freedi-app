import m from 'mithril';
import { MIX_STATUS, NEEDS_PART } from '@freedi/shared-types';
import { t } from '@/lib/i18n';
import { partAt } from '@/lib/needs/gameState';
import { sendLeftDraft } from '@/lib/needs/needDraft';
import { NeedsFrame } from '../NeedsFrame';
import type { NeedsStepAttrs } from '../stepScreen';
import { PickThree } from './PickThree';

/** Step 6: the class's needs are made and read by the teacher, then each student picks three. */

/** S6a: the phone waits, and hands over what the student did not send in time. */
const NeedsPreparing: m.Component<NeedsStepAttrs> = {
	oninit({ attrs: { game } }) {
		if (partAt(game)?.key === NEEDS_PART.mixing) void sendLeftDraft(game.mainId);
	},
	view({ attrs: { game } }) {
		const failed = game.mix?.status === MIX_STATUS.failed;

		return m(
			NeedsFrame,
			{ game },
			m(
				'.needs-card',
				{ role: 'status', 'data-testid': 'needs-preparing' },
				m('p.needs-card__title', t(failed ? 'needs.preparing.teacher' : 'needs.preparing.title')),
			),
		);
	},
};

export const NeedsPick: m.Component<NeedsStepAttrs> = {
	view({ attrs }) {
		const { game } = attrs;
		if (partAt(game)?.key !== NEEDS_PART.pick) return m(NeedsPreparing, attrs);

		// Another mix is another list: what was picked on the old one is gone from the screen.
		return [m(PickThree, { ...attrs, key: game.needsVersion })];
	},
};
