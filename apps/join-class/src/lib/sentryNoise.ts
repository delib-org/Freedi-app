import type { Event, EventHint } from '@sentry/browser';
import { isFirestoreInternalCrash, isTransientAuthNetworkError } from '@freedi/shared-utils';

/** Substring identifying join's Firebase bundle: see manualChunks in
 *  vite.config.ts. Note it is `firebase-`, not the main app's
 *  `vendor-firebase`, which is why this check cannot be copy-pasted. */
const FIREBASE_CHUNK_NAMES = ['firebase-'] as const;

/** A page opened before a release asks for a file that is gone since. The same failure of a script
 *  file is dropped by `ignoreErrors` ("Failed to fetch"); the screens offer a refresh. */
const MISSING_STYLE_FILE = 'Unable to preload CSS';

/** True for an event that is not worth a report: browser storage failures, offline noise, SDK internals, empty events. */
export function isNoise(event: Event, hint: EventHint): boolean {
	const error = hint.originalException;

	if (error instanceof Error && error.message?.includes('cancelled')) {
		return true;
	}

	if (error instanceof Error && error.message?.startsWith(MISSING_STYLE_FILE)) {
		return true;
	}

	const firebaseErr = error as { name?: string; code?: string } | undefined;
	if (firebaseErr?.name === 'FirebaseError' && firebaseErr?.code === 'unavailable') {
		return true;
	}

	if (error instanceof Error) {
		const msg = error.message;
		if (
			msg.includes('IndexedDB') ||
			msg.includes('indexedDB') ||
			msg.includes('backing store for indexedDB') ||
			error.name === 'IndexedDbTransactionError' ||
			error.name === 'UnknownError' ||
			error.name === 'QuotaExceededError'
		) {
			return true;
		}
	}

	const exceptionValues = event.exception?.values;
	if (
		exceptionValues?.some((exc) => {
			const val = `${exc.type ?? ''}: ${exc.value ?? ''}`;

			return (
				val.includes('IndexedDB') ||
				val.includes('indexedDB') ||
				val.includes('backing store') ||
				val.includes('QuotaExceededError') ||
				exc.type === 'UnknownError' ||
				exc.type === 'IndexedDbTransactionError'
			);
		})
	) {
		return true;
	}

	// The Firestore SDK's internal persistence crashes ("INTERNAL
	// ASSERTION FAILED (ID: b815)" and friends). Raised from inside the
	// minified bundle when its local target/persistence layer gets into a
	// bad state; not fixable from app code and repeats dozens of times in
	// a bad session.
	if (
		isFirestoreInternalCrash(event, error, {
			firebaseChunkNames: FIREBASE_CHUNK_NAMES,
		})
	) {
		return true;
	}

	// Offline / flaky network / ad-blocked identitytoolkit.
	if (isTransientAuthNetworkError(event, error)) {
		return true;
	}

	if (!event.exception && !event.message) {
		return true;
	}

	return false;
}
