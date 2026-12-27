// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const registerSW = vi.fn(() => Promise.resolve());
Object.defineProperty(navigator, 'serviceWorker', { value: { register: registerSW } });
vi.mock('@/lib/deferWork', () => ({ afterLoad: (fn: () => void) => fn() }));

async function fresh() {
	vi.resetModules();
	const trace = await import('@/lib/entryTrace');
	const worker = await import('@/lib/serviceWorker');

	return { trace, worker };
}

describe('when the service worker is registered', () => {
	beforeEach(() => {
		registerSW.mockClear();
		vi.useFakeTimers();
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	it('a link entry registers it only after the entry ends, once', async () => {
		const { trace, worker } = await fresh();
		trace.beginEntry('link');
		worker.requestServiceWorkerAfterEntry();
		expect(registerSW).not.toHaveBeenCalled();

		trace.finishEntry();
		trace.finishEntry();

		expect(registerSW).toHaveBeenCalledTimes(1);
	});

	it('a typed code from the front door registers it when that entry ends, not before', async () => {
		const { trace, worker } = await fresh();
		worker.requestServiceWorkerFromFrontDoor();
		trace.beginEntry('typedCode');
		worker.requestServiceWorkerAfterEntry();

		vi.advanceTimersByTime(worker.FRONT_DOOR_WORKER_DELAY_MS * 3);
		expect(registerSW).not.toHaveBeenCalled();

		trace.failEntry('error');

		expect(registerSW).toHaveBeenCalledTimes(1);
	});

	it('a typed code that is not a lesson (entry cancelled) still ends with the worker', async () => {
		const { trace, worker } = await fresh();
		trace.beginEntry('typedCode');
		worker.requestServiceWorkerAfterEntry();
		trace.cancelEntry();

		expect(registerSW).toHaveBeenCalledTimes(1);
	});

	it('someone who only sits at the front door gets it after the delay, not before', async () => {
		const { worker } = await fresh();
		worker.requestServiceWorkerFromFrontDoor();

		vi.advanceTimersByTime(worker.FRONT_DOOR_WORKER_DELAY_MS - 1);
		expect(registerSW).not.toHaveBeenCalled();

		vi.advanceTimersByTime(1);
		expect(registerSW).toHaveBeenCalledTimes(1);
	});

	it('the front door timer does not register in the middle of an entry that started meanwhile', async () => {
		const { trace, worker } = await fresh();
		worker.requestServiceWorkerFromFrontDoor();
		vi.advanceTimersByTime(worker.FRONT_DOOR_WORKER_DELAY_MS - 1000);
		trace.beginEntry('typedCode');
		vi.advanceTimersByTime(2000);
		expect(registerSW).not.toHaveBeenCalled();

		trace.finishEntry();

		expect(registerSW).toHaveBeenCalledTimes(1);
	});
});
