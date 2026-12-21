/**
 * A cap on how long a student waits for an App Check token (T1).
 *
 * Every Firebase request of the entry (sign-up, the code callable, Firestore) asks the App Check SDK
 * for a token first, and the SDK asks its provider, which loads Google's reCAPTCHA script and trades
 * its answer for a token: two more servers on the way to the lesson, with no limit of their own. On
 * a school filter that slows Google this alone has held a class on the splash.
 *
 * The SDK already carries on without a token when its provider fails: it sends a placeholder token
 * (`makeDummyTokenResult` in `@firebase/app-check`'s `getToken`) and the call goes through. So the
 * cap only has to make the provider FAIL after `capMs`. It does that without disturbing the SDK:
 *
 *  - the real exchange keeps running in the background and is never cancelled or counted as a
 *    failure, so the provider's own back-off (it throttles only after an HTTP error from the
 *    exchange) is not triggered by our giving up;
 *  - while that exchange is still pending, later calls fail at once instead of each waiting
 *    another `capMs`, so the requests that follow the first go out without a token, immediately;
 *  - the moment the exchange has a token, the next call hands it to the SDK, which stores it, and
 *    every request after that carries it. A token that arrives after we gave up is not lost.
 *
 * PLAN THIS WITH SERVER ENFORCEMENT. The servers do not enforce App Check today (pen test
 * 2026-11-30, L-2), which is the only reason a request without a token is allowed. The day
 * enforcement is switched on, a student whose token timed out here is refused: turn it on only with
 * this cap removed or lengthened, and after the entry trace (lib/entryTrace.ts) shows how many
 * students arrive without a token.
 */

export const APP_CHECK_CAP_MS = 3_000;

export type AppCheckWait = 'token' | 'timeout' | 'failed';

export interface CapOptions {
	capMs: number;
	/** Told how the first wait ended; a later token after a timeout is not reported again. */
	onOutcome?: (outcome: AppCheckWait) => void;
}

export class AppCheckSkipped extends Error {
	constructor() {
		super('App Check token not ready; the request goes on without one');
		this.name = 'AppCheckSkipped';
	}
}

type Fetch<T> = (isLimitedUse?: boolean) => Promise<T>;

/** `fetchToken` with the cap. Calls for a limited-use token go straight through. */
export function capTokenWait<T>(fetchToken: Fetch<T>, options: CapOptions): Fetch<T> {
	let inflight: Promise<T> | null = null;
	let ready: T | null = null;
	let gaveUp = false;
	let reported = false;

	const report = (outcome: AppCheckWait): void => {
		if (reported) return;
		reported = true;
		options.onOutcome?.(outcome);
	};

	const start = (): Promise<T> => {
		const request = fetchToken();
		inflight = request;
		request.then(
			(token) => {
				report('token');
				if (inflight === request) ready = token;
			},
			() => {
				report('failed');
				if (inflight === request) inflight = null;
				gaveUp = false;
			},
		);

		return request;
	};

	return (isLimitedUse?: boolean): Promise<T> => {
		if (isLimitedUse === true) return fetchToken(true);

		if (ready !== null) {
			const token = ready;
			ready = null;
			inflight = null;
			gaveUp = false;

			return Promise.resolve(token);
		}
		if (inflight !== null && gaveUp) return Promise.reject(new AppCheckSkipped());

		const request = inflight ?? start();

		return new Promise<T>((resolve, reject) => {
			const timer = setTimeout(() => {
				gaveUp = true;
				report('timeout');
				reject(new AppCheckSkipped());
			}, options.capMs);
			request.then(
				(token) => {
					clearTimeout(timer);
					// the SDK is about to store this one: it is not waiting in `ready` for another call
					if (inflight === request) {
						ready = null;
						inflight = null;
					}
					resolve(token);
				},
				(error: unknown) => {
					clearTimeout(timer);
					reject(error);
				},
			);
		});
	};
}
