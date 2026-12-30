import m from 'mithril';
import { NEEDS_PART } from '@freedi/shared-types';
import { classState } from '@/lib/classroom/classState';
import { serverNow } from '@/lib/classroom/serverClock';
import { partAt } from '@/lib/needs/gameState';
import { groupView } from '@/lib/needs/groupPace';
import type { NeedsStepAttrs } from '../stepScreen';
import { Round } from './Round';
import { WriteProposal } from './WriteProposal';

/** Step 7: the group talks about ideas, then writes one proposal together. */
export const OurProposal: m.Component<NeedsStepAttrs> = {
	view({ attrs }) {
		const { table } = classState;
		const own = { ...attrs, game: groupView(attrs.game, table, serverNow()) };
		if (partAt(own.game)?.key !== NEEDS_PART.write || !table) return m(Round, own);

		// A student who was moved writes with the other group.
		return [m(WriteProposal, { ...own, key: table.tableId, table })];
	},
};
