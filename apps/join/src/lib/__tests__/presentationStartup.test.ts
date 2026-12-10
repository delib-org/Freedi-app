import { describe, it, expect, vi } from 'vitest';
import { startWhenStillMounted } from '../presentationStartup';

/** A promise the test resolves by hand, to leave "during" an await. */
function deferred<T>(): { promise: Promise<T>; resolve: (v: T) => void } {
	let resolve!: (v: T) => void;
	const promise = new Promise<T>((r) => {
		resolve = r;
	});

	return { promise, resolve };
}

describe('startWhenStillMounted', () => {
	it('starts and hands over the teardown when still mounted', async () => {
		const teardown = vi.fn();
		const start = vi.fn(() => teardown);
		const onStarted = vi.fn();

		const outcome = await startWhenStillMounted(
			() => false,
			async () => true,
			start,
			onStarted,
		);

		expect(outcome).toBe('started');
		expect(onStarted).toHaveBeenCalledWith(teardown);
		expect(teardown).not.toHaveBeenCalled();
	});

	it('does not start anything when left during the awaited preparation', async () => {
		let disposed = false;
		const gate = deferred<boolean>();
		const start = vi.fn(() => vi.fn());
		const onStarted = vi.fn();

		const pending = startWhenStillMounted(
			() => disposed,
			() => gate.promise,
			start,
			onStarted,
		);
		disposed = true; // onremove runs while prepare is still awaiting
		gate.resolve(true);

		expect(await pending).toBe('disposed');
		expect(start).not.toHaveBeenCalled();
		expect(onStarted).not.toHaveBeenCalled();
	});

	it('tears down at once if left while start was running', async () => {
		let disposed = false;
		const teardown = vi.fn();
		const onStarted = vi.fn();

		const outcome = await startWhenStillMounted(
			() => disposed,
			async () => true,
			() => {
				disposed = true;

				return teardown;
			},
			onStarted,
		);

		expect(outcome).toBe('disposed');
		expect(teardown).toHaveBeenCalledTimes(1);
		expect(onStarted).not.toHaveBeenCalled();
	});

	it('skips (no start) when the viewer may not start, e.g. not an admin', async () => {
		const start = vi.fn(() => vi.fn());

		const outcome = await startWhenStillMounted(
			() => false,
			async () => false,
			start,
			vi.fn(),
		);

		expect(outcome).toBe('skipped');
		expect(start).not.toHaveBeenCalled();
	});
});
