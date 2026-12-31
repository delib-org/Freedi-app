import m from 'mithril';
import { guidingRoundOf } from '@freedi/shared-types';
import { classState } from '@/lib/classroom/classState';
import { serverNow } from '@/lib/classroom/serverClock';
import { groupView } from '@/lib/needs/groupPace';
import type { NeedsStepAttrs } from '../stepScreen';
import { ChooseQuestion } from './ChooseQuestion';
import { Round } from './Round';

/** The investigation questions: in every round the group chooses one, then talks about it. */
export const Guiding: m.Component<NeedsStepAttrs> = {
	view({ attrs }) {
		const own = { ...attrs, game: groupView(attrs.game, classState.table, serverNow()) };
		const now = guidingRoundOf(own.game);

		return now?.choosing
			? m(ChooseQuestion, { key: `ask-${now.round}`, ...own })
			: m(Round, { key: `talk-${now?.round}`, ...own });
	},
};
