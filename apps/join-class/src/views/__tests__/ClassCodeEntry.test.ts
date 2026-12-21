// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import m from 'mithril';

const h = vi.hoisted(() => ({
	resolves: [] as Array<{ resolve: (mainId: string | null) => void; reject: (e: unknown) => void }>,
}));

vi.mock('@/lib/i18n', () => ({ t: (key: string) => key }));
vi.mock('@/lib/serviceWorker', () => ({ requestServiceWorkerAfterEntry: vi.fn() }));
vi.mock('@/lib/user', () => ({ ensureUser: vi.fn().mockResolvedValue({ uid: 'u1' }) }));
vi.mock('@/lib/sentry', () => ({ captureEntryTrace: vi.fn(), captureException: vi.fn() }));
vi.mock('@/lib/lesson', () => ({
	normalizeClassCode: (raw: string) => (/^\d{6}$/.test(raw) ? raw : null),
	resolveClassCode: vi.fn(
		() =>
			new Promise<string | null>((resolve, reject) => {
				h.resolves.push({ resolve, reject });
			}),
	),
}));

import { ClassCode } from '../ClassCode';
import { mountSmoke, type Mounted } from './mountSmoke';
import { GIVE_UP_AFTER_MS, retryEntry, stopEntryProgress } from '@/lib/entryProgress';
import { cancelEntry } from '@/lib/entryTrace';

let mounted: Mounted | null = null;
const routeSet = vi.fn();
const flush = async (): Promise<void> => {
	for (let i = 0; i < 6; i += 1) await Promise.resolve();
};

async function open(): Promise<void> {
	mounted = mountSmoke(() => m(ClassCode));
	await flush();
}

describe('the code entry (ClassCode)', () => {
	beforeEach(() => {
		vi.useFakeTimers();
		h.resolves.length = 0;
		routeSet.mockClear();
		vi.spyOn(m.route, 'set').mockImplementation(routeSet);
		vi.spyOn(m.route, 'param').mockImplementation((() => '123456') as never);
	});

	afterEach(() => {
		mounted?.unmount();
		mounted = null;
		cancelEntry();
		stopEntryProgress();
		vi.useRealTimers();
		vi.restoreAllMocks();
	});

	it('a known code replaces the route with the lesson', async () => {
		await open();
		h.resolves[0].resolve('lesson1');
		await flush();

		expect(routeSet).toHaveBeenCalledWith('/m/lesson1', undefined, { replace: true });
	});

	it('an unknown code goes back to the door with the code kept', async () => {
		await open();
		h.resolves[0].resolve(null);
		await flush();

		expect(routeSet).toHaveBeenCalledWith(
			'/',
			{ code: '123456', error: 'unknown' },
			{ replace: true },
		);
	});

	it('after 55 s the door says "no connection", and the late answer does nothing', async () => {
		await open();
		await vi.advanceTimersByTimeAsync(GIVE_UP_AFTER_MS);

		expect(routeSet).toHaveBeenCalledTimes(1);
		expect(routeSet).toHaveBeenCalledWith(
			'/',
			{ code: '123456', error: 'offline' },
			{ replace: true },
		);

		h.resolves[0].resolve('lesson1');
		await flush();

		expect(routeSet).toHaveBeenCalledTimes(1);
	});

	it('the retry asks again, and only the second answer counts', async () => {
		await open();
		retryEntry();
		await flush();
		expect(h.resolves).toHaveLength(2);

		h.resolves[0].resolve('old-lesson');
		await flush();
		expect(routeSet).not.toHaveBeenCalled();

		h.resolves[1].resolve('lesson1');
		await flush();
		expect(routeSet).toHaveBeenCalledTimes(1);
		expect(routeSet).toHaveBeenCalledWith('/m/lesson1', undefined, { replace: true });
	});
});
