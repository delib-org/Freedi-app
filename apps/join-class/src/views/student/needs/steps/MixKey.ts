import m from 'mithril';
import { SEAM_MIX_KEY } from '@freedi/shared-types';
import { SideChoice } from './SideChoice';
import { TitledStep } from './TitledStep';
import type { NeedsStepAttrs } from '../stepScreen';

/** Step 3: what the groups are mixed by. The plan names it, so another kind of game brings its own screen. */
const MIX_KEY_SCREENS: Record<string, m.ComponentTypes<NeedsStepAttrs>> = {
	[SEAM_MIX_KEY.side]: SideChoice,
};

export const MixKey: m.Component<NeedsStepAttrs> = {
	view({ attrs }) {
		return m(MIX_KEY_SCREENS[attrs.game.plan.seams.mixKey] ?? TitledStep, attrs);
	},
};
