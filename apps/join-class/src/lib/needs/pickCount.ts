import m from 'mithril';
import { captureException } from '../sentry';
import { classNeedsStage } from './api';

/** How many students picked, while the class picks. Asked from the server: nobody may read who picked what. */

const REFRESH_MS = 5_000;

/** `null` until the first answer. */
export const pickCount: { picked: number | null } = { picked: null };

export function watchPickCount(mainId: string): () => void {
	let stopped = false;
	let failed = false;
	let timer: ReturnType<typeof setTimeout> | undefined;

	async function ask(): Promise<void> {
		try {
			const { picked } = await classNeedsStage({ mainId });
			if (stopped) return;
			pickCount.picked = picked;
			failed = false;
			m.redraw();
		} catch (error) {
			// The last number stays; only the first failure in a row is reported.
			if (!failed) captureException(error, { operation: 'needs.pickCount', mainId });
			failed = true;
		}
		if (!stopped) timer = setTimeout(() => void ask(), REFRESH_MS);
	}
	pickCount.picked = null;
	void ask();

	return () => {
		stopped = true;
		clearTimeout(timer);
		pickCount.picked = null;
	};
}
