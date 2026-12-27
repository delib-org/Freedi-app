import m from 'mithril';
import { guidingRoundOf } from '@freedi/shared-types';
import type { NeedsStepAttrs } from '../stepScreen';
import { ChooseQuestion } from './ChooseQuestion';
import { Round } from './Round';

/** The investigation questions: in every round the group chooses one, then talks about it. */
export const Guiding: m.Component<NeedsStepAttrs> = {
	view({ attrs }) {
		const now = guidingRoundOf(attrs.game);

		return now?.choosing
			? m(ChooseQuestion, { key: `ask-${now.round}`, ...attrs })
			: m(Round, { key: `talk-${now?.round}`, ...attrs });
	},
};
