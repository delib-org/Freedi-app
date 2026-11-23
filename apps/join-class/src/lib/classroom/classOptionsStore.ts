import type { Statement } from '@freedi/shared-types';
import type { Unsubscribe } from '../firebase';
import { listenClassOptions } from './c3Data';

/**
 * One listener on the lesson's options for the whole student session, shared by every screen
 * that reads them (Proposals, All proposals, Vote, Summary). Each screen used to open its own
 * listener over every option of the lesson and close it on the next step: a class of 30 phones
 * paid the whole read again at every step. Now the first reader opens it, later readers get the
 * last snapshot at once, and the listener closes only after nobody has read for a moment (the
 * gap between two steps is a screen unmounting and the next one mounting).
 */

/** How long the listener stays open with no reader (covers the gap between two steps). */
export const OPTIONS_LINGER_MS = 5000;

type OptionsCallback = (options: Statement[]) => void;

interface Shared {
	lessonId: string;
	stop: Unsubscribe;
	listeners: Set<OptionsCallback>;
	latest: Statement[] | null;
	lingerTimer: ReturnType<typeof setTimeout> | null;
}

let shared: Shared | null = null;

function close(): void {
	if (!shared) return;
	if (shared.lingerTimer) clearTimeout(shared.lingerTimer);
	shared.stop();
	shared = null;
}

function open(lessonId: string, onError?: (error: Error) => void): Shared {
	const created: Shared = {
		lessonId,
		stop: () => undefined,
		listeners: new Set(),
		latest: null,
		lingerTimer: null,
	};
	created.stop = listenClassOptions(
		lessonId,
		(options) => {
			created.latest = options;
			for (const listener of [...created.listeners]) listener(options);
		},
		onError,
	);

	return created;
}

/**
 * Read the lesson's options. `onData` gets the last snapshot straight away when there is one.
 * The returned function stops this reader; the listener itself closes after OPTIONS_LINGER_MS
 * with no reader.
 */
export function subscribeClassOptions(
	lessonId: string,
	onData: OptionsCallback,
	onError?: (error: Error) => void,
): Unsubscribe {
	if (shared && shared.lessonId !== lessonId) close();
	if (!shared) shared = open(lessonId, onError);
	const mine = shared;
	if (mine.lingerTimer) {
		clearTimeout(mine.lingerTimer);
		mine.lingerTimer = null;
	}
	mine.listeners.add(onData);
	if (mine.latest) onData(mine.latest);

	return () => {
		mine.listeners.delete(onData);
		if (mine.listeners.size > 0 || shared !== mine) return;
		mine.lingerTimer = setTimeout(() => {
			if (shared === mine && mine.listeners.size === 0) close();
		}, OPTIONS_LINGER_MS);
	};
}

/** Close the shared listener now (the student left the lesson). */
export function stopClassOptions(): void {
	close();
}
