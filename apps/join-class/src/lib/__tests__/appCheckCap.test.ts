import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Mock } from 'vitest';
import { AppCheckSkipped, capTokenWait } from '../appCheckCap';

const CAP = 3000;

interface Deferred<T> {
	promise: Promise<T>;
	resolve: (v: T) => void;
	reject: (e: unknown) => void;
}

function deferred<T>(): Deferred<T> {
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

	/** Every exchange is a fresh promise, like the SDK's: the tests count them. */
	function exchanges<T>(): {
		fetchToken: Mock<(isLimitedUse?: boolean) => Promise<T>>;
		all: Deferred<T>[];
	} {
		const all: Deferred<T>[] = [];
		const fetchToken = vi.fn((): Promise<T> => {
			const next = deferred<T>();
			all.push(next);

			return next.promise;
		});

		return { fetchToken, all };
	}

	it('a token that arrives after the timeout is kept and used by the next call, with no new exchange', async () => {
		const { fetchToken, all } = exchanges<string>();
		const outcomes: string[] = [];
		const get = capTokenWait(fetchToken, { capMs: CAP, onOutcome: (o) => outcomes.push(o) });

		const first = get();
		const firstFailed = expect(first).rejects.toBeInstanceOf(AppCheckSkipped);
		await vi.advanceTimersByTimeAsync(CAP);
		await firstFailed;

		all[0].resolve('late');
		await vi.advanceTimersByTimeAsync(0);

		await expect(get()).resolves.toBe('late');
		expect(fetchToken).toHaveBeenCalledTimes(1);
		// the entry already recorded the timeout; the late token does not rewrite it
		expect(outcomes).toEqual(['timeout']);
	});

	it('a late token that has run out is dropped, and the next call asks again', async () => {
		const { fetchToken, all } = exchanges<{ exp: number }>();
		let now = 0;
		const get = capTokenWait(fetchToken, { capMs: CAP, isFresh: (t) => t.exp > now });

		const first = get();
		const firstFailed = expect(first).rejects.toBeInstanceOf(AppCheckSkipped);
		await vi.advanceTimersByTimeAsync(CAP);
		await firstFailed;
		all[0].resolve({ exp: 10 });
		await vi.advanceTimersByTimeAsync(0);
		now = 20;

		const next = get();
		all[1].resolve({ exp: 100 });

		await expect(next).resolves.toEqual({ exp: 100 });
		expect(fetchToken).toHaveBeenCalledTimes(2);
	});

	it('a call that arrives 2 s into an exchange waits only the 1 s that is left', async () => {
		const { fetchToken } = exchanges<string>();
		const get = capTokenWait(fetchToken, { capMs: CAP });

		const first = get();
		const firstFailed = expect(first).rejects.toBeInstanceOf(AppCheckSkipped);
		await vi.advanceTimersByTimeAsync(2000);
		const second = get();
		const secondFailed = expect(second).rejects.toBeInstanceOf(AppCheckSkipped);
		await vi.advanceTimersByTimeAsync(1000);

		await firstFailed;
		await secondFailed;
		expect(fetchToken).toHaveBeenCalledTimes(1);
	});

	it('every call after the cap fails at once, with no timer and no new exchange', async () => {
		const { fetchToken } = exchanges<string>();
		const get = capTokenWait(fetchToken, { capMs: CAP });
		const first = get();
		const firstFailed = expect(first).rejects.toBeInstanceOf(AppCheckSkipped);
		await vi.advanceTimersByTimeAsync(CAP);
		await firstFailed;

		for (let i = 0; i < 5; i++) await expect(get()).rejects.toBeInstanceOf(AppCheckSkipped);

		expect(vi.getTimerCount()).toBe(0);
		expect(fetchToken).toHaveBeenCalledTimes(1);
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
