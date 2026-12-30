import { LATE_NEEDS_MS, NEEDS_PART, NEEDS_STATE } from '@freedi/shared-types';
import { pause } from '../engine/pause';
import { partAt } from '../engine/partAt';
import { needsSourceOf } from '../seams/resolve';
import { needsGroups } from './seating';
import type { StepHandler } from './stepHandler';

/**
 * Step 5: the groups talk, then each student writes one need. A phone sends an unsent draft when
 * the time is over, so the mix that follows waits a moment for the last ones.
 */
export const needsInput: StepHandler = {
	refusal: needsGroups,

	/** A class that already has its needs does not hear the explanation again. */
	landsOn: ({ needsState }) => (needsState === NEEDS_STATE.none ? null : NEEDS_PART.round),

	async close({ game, now }) {
		const willMix =
			partAt(game).part.key === NEEDS_PART.mixing && game.needsState === NEEDS_STATE.none;
		if (!willMix || !needsSourceOf(game).takesRawNeeds) return;
		await pause((game.enteredAt ?? now) + LATE_NEEDS_MS - now);
	},
};
