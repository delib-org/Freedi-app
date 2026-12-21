import m from 'mithril';
import { NEEDS_PART } from '@freedi/shared-types';
import { classState } from '@/lib/classroom/classState';
import { partAt } from '@/lib/needs/gameState';
import type { NeedsStepAttrs } from '../stepScreen';
import { Round } from './Round';
import { WriteProposal } from './WriteProposal';

/** Step 7: the group talks about ideas, then writes one proposal together. */
export const OurProposal: m.Component<NeedsStepAttrs> = {
	view({ attrs }) {
		const { table } = classState;
		if (partAt(attrs.game)?.key !== NEEDS_PART.write || !table) return m(Round, attrs);

		// A student who was moved writes with the other group.
		return [m(WriteProposal, { ...attrs, key: table.tableId, table })];
	},
};
