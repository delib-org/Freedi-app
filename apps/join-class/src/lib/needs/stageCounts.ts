import m from 'mithril';
import type { ClassNeedsRatingStage, ClassNeedsStageResponse } from '@freedi/shared-types';
import { captureException } from '../sentry';
import { classNeedsStage } from './api';

/** How far the class is while each student works alone. Asked from the server: nobody may read who picked what. */

const REFRESH_MS = 5_000;

export interface StageCounts {
	/** Students who picked their needs; `null` until the first answer. */
	picked: number | null;
	/** Who they are; `null` until the server says. */
	pickedUids: string[] | null;
	/** At the pick: who has started. */
	pickingUids: string[] | null;
	/** Students who have proposals to compare, and who finished. */
	comparing: NonNullable<ClassNeedsStageResponse['comparing']> | null;
	/** The rating: who finished a first set and how many ratings each proposal has. Never a face. */
	rating: ClassNeedsRatingStage | null;
}

const UNKNOWN: Readonly<StageCounts> = {
	picked: null,
	pickedUids: null,
	pickingUids: null,
	comparing: null,
	rating: null,
};

export const stageCounts: StageCounts = { ...UNKNOWN };

const clear = (): void => void Object.assign(stageCounts, UNKNOWN);

export function watchStageCounts(mainId: string): () => void {
	let stopped = false;
	let failed = false;
	let timer: ReturnType<typeof setTimeout> | undefined;

	async function ask(): Promise<void> {
		try {
			const answer = await classNeedsStage({ mainId });
			if (stopped) return;
			const { picked, pickedUids = null, pickingUids = null } = answer;
			const { comparing = null, rating = null } = answer;
			Object.assign(stageCounts, { picked, pickedUids, pickingUids, comparing, rating });
			failed = false;
			m.redraw();
		} catch (error) {
			// The last numbers stay; only the first failure in a row is reported.
			if (!failed) captureException(error, { operation: 'needs.stageCounts', mainId });
			failed = true;
		}
		if (!stopped) timer = setTimeout(() => void ask(), REFRESH_MS);
	}
	clear();
	void ask();

	return () => {
		stopped = true;
		clearTimeout(timer);
		clear();
	};
}
