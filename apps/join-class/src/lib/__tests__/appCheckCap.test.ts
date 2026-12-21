import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppCheckSkipped, capTokenWait } from '../appCheckCap';

const CAP = 3000;

function deferred<T>(): {
	promise: Promise<T>;
	resolve: (v: T) => void;
	reject: (e: unknown) => void;
} {
	let resolve: (v: T) => void = () => undefined;
	let reject: (e: unknown) => void = () => undefined;
	const promise = new Promise<T>((ok, no) => {
		resolve = ok;
		reject = no;
	});

	return { promise, resolve, reject };
}

describe('the App Check cap', () => {
	beforeEach(() => {
		vi.useFakeTimers();
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	it('hands the token through when it comes in time', async () => {
		const outcomes: string[] = [];
		const slow = deferred<string>();
		const get = capTokenWait(() => slow.promise, {
			capMs: CAP,
			onOutcome: (o) => outcomes.push(o),
		});

		const asked = get();
		await vi.advanceTimersByTimeAsync(CAP - 1);
		slow.resolve('real');

		await expect(asked).resolves.toBe('real');
		expect(outcomes).toEqual(['token']);
	});

	it('gives up after 3 s so the request goes on without a token', async () => {
		const outcomes: string[] = [];
		const get = capTokenWait(() => deferred<string>().promise, {
			capMs: CAP,
			onOutcome: (o) => outcomes.push(o),
		});

		const asked = get();
		const caught = expect(asked).rejects.toBeInstanceOf(AppCheckSkipped);
		await vi.advanceTimersByTimeAsync(CAP);

		await caught;
		expect(outcomes).toEqual(['timeout']);
	});

	it('does not make the next requests wait another 3 s while the exchange is still pending', async () => {
		const fetchToken = vi.fn(() => deferred<string>().promise);
		const get = capTokenWait(fetchToken, { capMs: CAP });

		const first = get();
		const firstFailed = expect(first).rejects.toBeInstanceOf(AppCheckSkipped);
		await vi.advanceTimersByTimeAsync(CAP);
		await firstFailed;

		// no timer advance: these must fail at once, and must not start a second exchange
		await expect(get()).rejects.toBeInstanceOf(AppCheckSkipped);
		await expect(get()).rejects.toBeInstanceOf(AppCheckSkipped);
		expect(fetchToken).toHaveBeenCalledTimes(1);
	});

	it('a token that arrives after the timeout is not lost: the next request gets it', async () => {
		const slow = deferred<string>();
		const outcomes: string[] = [];
		const get = capTokenWait(() => slow.promise, {
			capMs: CAP,
			onOutcome: (o) => outcomes.push(o),
		});

		const first = get();
		const firstFailed = expect(first).rejects.toBeInstanceOf(AppCheckSkipped);
		await vi.advanceTimersByTimeAsync(CAP);
		await firstFailed;

		slow.resolve('late');
		await vi.advanceTimersByTimeAsync(0);

		await expect(get()).resolves.toBe('late');
		// the entry already recorded the timeout; the late token does not rewrite it
		expect(outcomes).toEqual(['timeout']);
	});

	it('a failed exchange is tried again by the next call, not stuck', async () => {
		const attempts = [deferred<string>(), deferred<string>()];
		const fetchToken = vi.fn(() => attempts[fetchToken.mock.calls.length - 1].promise);
		const get = capTokenWait(fetchToken, { capMs: CAP });

		const first = get();
		attempts[0].reject(new Error('recaptcha-error'));
		await expect(first).rejects.toThrow('recaptcha-error');

		const second = get();
		attempts[1].resolve('second');

		await expect(second).resolves.toBe('second');
		expect(fetchToken).toHaveBeenCalledTimes(2);
	});

	it('a timed-out first wait does not delay a later token that is ready quickly', async () => {
		const attempts = [deferred<string>(), deferred<string>()];
		const fetchToken = vi.fn(() => attempts[fetchToken.mock.calls.length - 1].promise);
		const get = capTokenWait(fetchToken, { capMs: CAP });

		const first = get();
		const firstFailed = expect(first).rejects.toBeInstanceOf(AppCheckSkipped);
		await vi.advanceTimersByTimeAsync(CAP);
		await firstFailed;
		attempts[0].reject(new Error('blocked by a filter'));
		await vi.advanceTimersByTimeAsync(0);

		const later = get();
		attempts[1].resolve('fresh');

		await expect(later).resolves.toBe('fresh');
	});

	it('a limited-use request is never capped', async () => {
		const slow = deferred<string>();
		const fetchToken = vi.fn(() => slow.promise);
		const get = capTokenWait(fetchToken, { capMs: CAP });

		const asked = get(true);
		await vi.advanceTimersByTimeAsync(CAP * 10);
		slow.resolve('limited');

		await expect(asked).resolves.toBe('limited');
		expect(fetchToken).toHaveBeenCalledWith(true);
	});
});
