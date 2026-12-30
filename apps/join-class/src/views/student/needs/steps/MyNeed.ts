import m from 'mithril';
import { NEEDS_PART } from '@freedi/shared-types';
import { classState } from '@/lib/classroom/classState';
import { serverNow } from '@/lib/classroom/serverClock';
import { partAt } from '@/lib/needs/gameState';
import { groupView } from '@/lib/needs/groupPace';
import type { NeedsStepAttrs } from '../stepScreen';
import { Explain } from './Explain';
import { Round } from './Round';
import { WriteNeed } from './WriteNeed';

/** Step 5: need or solution, then the group talks, then each student writes one need. */
export const MyNeed: m.Component<NeedsStepAttrs> = {
	view({ attrs }) {
		const game = groupView(attrs.game, classState.table, serverNow());
		const part = partAt(game)?.key;
		if (part === NEEDS_PART.explain) return m(Explain, attrs);
		const own = { ...attrs, game };

		return part === NEEDS_PART.write ? m(WriteNeed, own) : m(Round, own);
	},
};
