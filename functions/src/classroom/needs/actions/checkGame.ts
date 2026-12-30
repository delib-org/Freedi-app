import { NEEDS_REFUSAL } from '@freedi/shared-types';
import type { ClassNeedsGame, NeedsRefusal } from '@freedi/shared-types';
import { isLive } from '../engine/live';
import { isApprovalLate, teacherChecks } from '../proposals/teacherCheck';

/** Why the teacher cannot decide on a proposal now, or null. */
export function checkRefusal(game: ClassNeedsGame, now: number): NeedsRefusal | null {
	if (!isLive(game)) return NEEDS_REFUSAL.notLive;
	if (!teacherChecks(game)) return NEEDS_REFUSAL.notNow;

	return isApprovalLate(game, now) ? NEEDS_REFUSAL.tooLate : null;
}
