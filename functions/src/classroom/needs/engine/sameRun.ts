import { WORK_STATUS } from '@freedi/shared-types';
import type { GameWork } from '@freedi/shared-types';

/** The same run, not a later entry to the same part and not a rerun by the sweep. */
export const isSameRun = (work: GameWork | undefined, run: GameWork | undefined): boolean =>
	work?.status === WORK_STATUS.running &&
	work.key === run?.key &&
	work.startedAt === run.startedAt &&
	work.attempt === run.attempt;
