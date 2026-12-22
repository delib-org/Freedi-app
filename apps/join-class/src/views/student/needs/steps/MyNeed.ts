import m from 'mithril';
import { NEEDS_PART } from '@freedi/shared-types';
import { partAt } from '@/lib/needs/gameState';
import type { NeedsStepAttrs } from '../stepScreen';
import { Round } from './Round';
import { WriteNeed } from './WriteNeed';

/** Step 5: the group talks, then each student writes one need. */
export const MyNeed: m.Component<NeedsStepAttrs> = {
	view({ attrs }) {
		return partAt(attrs.game)?.key === NEEDS_PART.write ? m(WriteNeed, attrs) : m(Round, attrs);
	},
};
