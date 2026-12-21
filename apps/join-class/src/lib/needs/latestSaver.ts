/**
 * Saves the latest of a student's changing answers (a slider, picks, placements): waits for a
 * pause, writes one at a time so an older value never lands after a newer one, and retries by
 * itself. The value on screen is never taken back because a save failed.
 */

const RETRY_BASE_MS = 2_000;
const RETRY_MAX_MS = 30_000;

export type SaveStatus = 'idle' | 'saving' | 'saved' | 'retrying';

export interface LatestSaverDeps<T> {
	save: (value: T) => Promise<void>;
	/** Pause after the last change before it is written. */
	pauseMs: number;
	/** Someone who never pauses is saved at least this often. */
	maxWaitMs?: number;
	onStatus: (status: SaveStatus) => void;
}

export interface LatestSaver<T> {
	/** A new value: saved after the pause. */
	change: (value: T) => void;
	/** Save what waits, now (the confirm button). */
	flush: () => void;
	/** The screen is left: what waits is written once more, then nothing. */
	close: () => void;
}

export function createLatestSaver<T>(deps: LatestSaverDeps<T>): LatestSaver<T> {
	let waiting: { value: T } | null = null;
	let timer: ReturnType<typeof setTimeout> | null = null;
	let writing = false;
	let failures = 0;
	/** When the oldest value that is not on its way yet was made. */
	let since: number | null = null;
	let closed = false;

	function schedule(ms: number): void {
		if (timer !== null) clearTimeout(timer);
		timer = setTimeout(() => void write(), ms);
	}

	function report(status: SaveStatus): void {
		if (!closed) deps.onStatus(status);
	}

	async function write(): Promise<void> {
		if (timer !== null) clearTimeout(timer);
		timer = null;
		if (writing || !waiting) return;
		const { value } = waiting;
		waiting = null;
		since = null;
		writing = true;
		report('saving');
		try {
			await deps.save(value);
			failures = 0;
			if (!waiting) report('saved');
		} catch {
			// `save` reports its own error; here the value waits for another try.
			waiting = waiting ?? { value };
			failures += 1;
			report('retrying');
		} finally {
			writing = false;
		}
		if (!waiting) return;
		if (closed && failures > 0) waiting = null;
		else if (failures > 0) schedule(Math.min(RETRY_BASE_MS * 2 ** (failures - 1), RETRY_MAX_MS));
		else if (timer === null) void write();
	}

	/** A phone that is put away may stop its timers, or never come back. */
	const onHidden = (): void => {
		if (document.visibilityState === 'hidden') void write();
	};
	if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onHidden);

	return {
		change(value) {
			waiting = { value };
			failures = 0;
			report('idle');
			since ??= Date.now();
			const latest = since + (deps.maxWaitMs ?? Number.POSITIVE_INFINITY) - Date.now();
			schedule(Math.max(0, Math.min(deps.pauseMs, latest)));
		},
		flush() {
			void write();
		},
		close() {
			closed = true;
			if (typeof document !== 'undefined') {
				document.removeEventListener('visibilitychange', onHidden);
			}
			void write();
		},
	};
}
