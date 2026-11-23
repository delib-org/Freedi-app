import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Statement } from '@freedi/shared-types';

const listen = vi.hoisted(() => vi.fn());

vi.mock('../c3Data', () => ({ listenClassOptions: listen }));

import { OPTIONS_LINGER_MS, stopClassOptions, subscribeClassOptions } from '../classOptionsStore';

const option = { statementId: 'o1' } as Statement;
let push: (options: Statement[]) => void = () => undefined;
const stopFirestore = vi.fn();

describe('the shared class options listener', () => {
	beforeEach(() => {
		vi.useFakeTimers();
		listen.mockReset();
		stopFirestore.mockReset();
		listen.mockImplementation((_id: string, onData: (o: Statement[]) => void) => {
			push = onData;

			return stopFirestore;
		});
	});

	afterEach(() => {
		stopClassOptions();
		vi.useRealTimers();
	});

	it('opens one listener for two readers and gives a late reader the last snapshot at once', () => {
		const first = vi.fn();
		subscribeClassOptions('lesson', first);
		push([option]);
		const second = vi.fn();
		subscribeClassOptions('lesson', second);

		expect(listen).toHaveBeenCalledTimes(1);
		expect(first).toHaveBeenCalledWith([option]);
		expect(second).toHaveBeenCalledWith([option]);
	});

	it('survives the gap between two steps and closes after nobody reads', () => {
		const stop = subscribeClassOptions('lesson', vi.fn());
		stop();
		vi.advanceTimersByTime(OPTIONS_LINGER_MS - 1);
		subscribeClassOptions('lesson', vi.fn());
		vi.advanceTimersByTime(OPTIONS_LINGER_MS * 2);

		expect(listen).toHaveBeenCalledTimes(1);
		expect(stopFirestore).not.toHaveBeenCalled();
	});

	it('closes once the last reader has gone and the linger is over', () => {
		const stop = subscribeClassOptions('lesson', vi.fn());
		stop();
		vi.advanceTimersByTime(OPTIONS_LINGER_MS + 1);

		expect(stopFirestore).toHaveBeenCalledTimes(1);
	});

	it('opens a new listener for another lesson', () => {
		subscribeClassOptions('a', vi.fn());
		subscribeClassOptions('b', vi.fn());

		expect(listen).toHaveBeenCalledTimes(2);
		expect(stopFirestore).toHaveBeenCalledTimes(1);
	});
});
