import m from 'mithril';
import type { ClassNeedsStageResponse } from '@freedi/shared-types';
import { captureException } from '../sentry';
import { classNeedsStage } from './api';

/** How far the class is while each student works alone. Asked from the server: nobody may read who did what. */

const REFRESH_MS = 5_000;

export interface StageCounts {
	/** Students who picked their needs; `null` until the first answer. */
	picked: number | null;
	/** Students who have proposals to compare, and who finished. */
	comparing: NonNullable<ClassNeedsStageResponse['comparing']> | null;
}

export const stageCounts: StageCounts = { picked: null, comparing: null };

const clear = (): void => void Object.assign(stageCounts, { picked: null, comparing: null });

export function watchStageCounts(mainId: string): () => void {
	let stopped = false;
	let failed = false;
	let timer: ReturnType<typeof setTimeout> | undefined;

	async function ask(): Promise<void> {
		try {
			const { picked, comparing = null } = await classNeedsStage({ mainId });
			if (stopped) return;
			Object.assign(stageCounts, { picked, comparing });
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
