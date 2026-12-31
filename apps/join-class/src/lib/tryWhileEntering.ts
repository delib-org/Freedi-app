import { currentEntryProgress } from '@/lib/entryProgress';

/** Pause between two tries of the same entry. */
export const TRY_AGAIN_MS = 3_000;

const isRefused = (error: unknown): boolean =>
	(error as { code?: unknown } | null)?.code === 'permission-denied';

const pause = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * One failed read on a weak network is not the end of an entry: it is tried again for as long as
 * the student is shown "entering" (the 55 s of `entryProgress`). A refusal is final at once.
 * `isStale` says that the screen was left, or that another attempt took over.
 */
export async function tryWhileEntering(
	attempt: () => Promise<void>,
	isStale: () => boolean,
): Promise<void> {
	for (;;) {
		try {
			return await attempt();
		} catch (error) {
			const isOver = (): boolean => isStale() || currentEntryProgress() === null;
			if (isRefused(error) || isOver()) throw error;
			console.info('[entry] a read failed, trying again:', error);
			await pause(TRY_AGAIN_MS);
			if (isOver()) throw error;
		}
	}
}
