// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import m from 'mithril';

const h = vi.hoisted(() => ({
	loads: [] as Array<{ resolve: () => void; reject: (error: unknown) => void }>,
	main: null as null | Record<string, unknown>,
	admin: false,
	stageViews: 0,
	subscribeMain: vi.fn(),
	subscribeSubs: vi.fn(),
	unsubMain: vi.fn(),
	unsubSubs: vi.fn(),
	params: { mid: 'lesson1' } as Record<string, string>,
}));

vi.mock('@/lib/i18n', () => ({ t: (key: string) => key }));
vi.mock('@/lib/user', () => ({ ensureUser: vi.fn().mockResolvedValue({ uid: 'u1' }) }));
vi.mock('@/lib/sentry', () => ({ captureEntryTrace: vi.fn(), captureException: vi.fn() }));
vi.mock('@/lib/classroom/serverClock', () => ({ initServerClock: vi.fn() }));
vi.mock('@/views/student/prefetchSteps', () => ({ prefetchFirstStepChunk: vi.fn() }));
vi.mock('@/components/WizColLockup', () => ({ WizColLockup: { view: () => m('span') } }));
vi.mock('@/views/student/useStudentStage', () => ({ useStudentStage: () => true }));
vi.mock('@/views/student/StudentStage', () => ({
	StudentStage: {
		view: () => {
			h.stageViews += 1;

			return m('.student-stage', 'stage');
		},
	},
}));
vi.mock('@/lib/admin', () => ({
	isAdmin: () => h.admin,
	checkAdminStatus: vi.fn().mockResolvedValue(undefined),
	probeAdminSubscription: vi.fn().mockResolvedValue(false),
}));
vi.mock('@/lib/store', () => ({
	getMainStatement: () => h.main,
	setFollowLessonLanguage: vi.fn(),
	loadMainStatement: vi.fn(
		() =>
			new Promise<void>((resolve, reject) => {
				h.loads.push({ resolve, reject });
			}),
	),
	subscribeMainStatement: (...args: unknown[]) => {
		h.subscribeMain(...args);

		return h.unsubMain;
	},
	subscribeSubQuestions: (...args: unknown[]) => {
		h.subscribeSubs(...args);

		return h.unsubSubs;
	},
}));

import { MainHub } from '../MainHub';
import { mountSmoke, type Mounted } from './mountSmoke';
import { GIVE_UP_AFTER_MS, RETRY_AFTER_MS, stopEntryProgress } from '@/lib/entryProgress';
import { cancelEntry } from '@/lib/entryTrace';
import { TRY_AGAIN_MS } from '@/lib/tryWhileEntering';

const LESSON = {
	statementId: 'lesson1',
	creatorId: 'teacher',
	statementSettings: { lessonPlan: {} },
};
let mounted: Mounted | null = null;
const routeSet = vi.fn();

const flush = async (): Promise<void> => {
	for (let i = 0; i < 6; i += 1) await Promise.resolve();
};

/** Mounts the hub and lets it get as far as the lesson read. */
async function open(): Promise<HTMLElement> {
	mounted = mountSmoke(() => m(MainHub, { key: 'lesson1' }));
	await flush();

	return mounted.root;
}

describe('the lesson entry (MainHub)', () => {
	beforeEach(() => {
		vi.useFakeTimers();
		m.route.prefix = '';
		h.loads.length = 0;
		h.main = null;
		h.admin = false;
		h.stageViews = 0;
		h.params = { mid: 'lesson1' };
		for (const fn of [h.subscribeMain, h.subscribeSubs, h.unsubMain, h.unsubSubs, routeSet]) {
			fn.mockClear();
		}
		vi.spyOn(m.route, 'set').mockImplementation(routeSet);
		vi.spyOn(m.route, 'param').mockImplementation(((name: string) => h.params[name]) as never);
	});

	afterEach(() => {
		mounted?.unmount();
		mounted = null;
		cancelEntry();
		stopEntryProgress();
		vi.useRealTimers();
		vi.restoreAllMocks();
	});

	it('a student gets the stage, with both listeners attached', async () => {
		const root = await open();
		h.main = LESSON;
		h.loads[0].resolve();
		await flush();
		m.redraw.sync();

		expect(root.querySelector('.student-stage')).not.toBeNull();
		expect(h.subscribeMain).toHaveBeenCalledTimes(1);
		expect(h.subscribeSubs).toHaveBeenCalledTimes(1);
	});

	it('the teacher of the lesson goes to the console and never sees the student screen', async () => {
		const root = await open();
		h.main = LESSON;
		h.admin = true;
		h.loads[0].resolve();
		await flush();
		m.redraw.sync();

		expect(routeSet).toHaveBeenCalledWith('/t/lesson1', undefined, { replace: true });
		expect(h.stageViews).toBe(0);
		expect(root.querySelector('.student-stage')).toBeNull();
		expect(h.subscribeMain).not.toHaveBeenCalled();
	});

	it('a refused read says "unavailable" and offers no retry', async () => {
		const root = await open();
		h.loads[0].reject(Object.assign(new Error('denied'), { code: 'permission-denied' }));
		await flush();
		m.redraw.sync();

		expect(root.textContent).toContain('lesson.unavailable');
		expect(root.querySelector('[data-testid="lesson-retry"]')).toBeNull();
	});

	it('keeps trying after a lost connection, and gets in without a press (FREEDI-APP-49)', async () => {
		const root = await open();
		h.loads[0].reject(Object.assign(new Error('offline'), { code: 'unavailable' }));
		await flush();
		m.redraw.sync();
		expect(root.textContent).not.toContain('lesson.load_failed');

		await vi.advanceTimersByTimeAsync(TRY_AGAIN_MS);
		expect(h.loads).toHaveLength(2);
		h.main = LESSON;
		h.loads[1].resolve();
		await flush();
		m.redraw.sync();

		expect(root.querySelector('.student-stage')).not.toBeNull();
		expect(h.subscribeMain).toHaveBeenCalledTimes(1);
	});

	it('stops trying when the 55 s are over, and only then shows the failure', async () => {
		const root = await open();
		const failLatest = async (): Promise<void> => {
			h.loads[h.loads.length - 1].reject(new Error('offline'));
			await flush();
		};
		await failLatest();
		while (h.loads.length < 5) {
			await vi.advanceTimersByTimeAsync(TRY_AGAIN_MS);
			await failLatest();
		}
		m.redraw.sync();
		expect(root.textContent).not.toContain('lesson.load_failed');

		await vi.advanceTimersByTimeAsync(GIVE_UP_AFTER_MS);
		const tries = h.loads.length;
		m.redraw.sync();
		expect(root.textContent).toContain('lesson.load_failed');

		await vi.advanceTimersByTimeAsync(GIVE_UP_AFTER_MS);
		expect(h.loads).toHaveLength(tries);
	});

	it('leaving the screen between two tries stops them', async () => {
		await open();
		h.loads[0].reject(new Error('offline'));
		await flush();
		mounted?.unmount();
		mounted = null;
		await vi.advanceTimersByTimeAsync(TRY_AGAIN_MS * 3);

		expect(h.loads).toHaveLength(1);
	});

	it('leaving the screen mid-load leaves no listener behind', async () => {
		await open();
		mounted?.unmount();
		mounted = null;
		h.main = LESSON;
		h.loads[0].resolve();
		await flush();

		expect(h.subscribeMain).not.toHaveBeenCalled();
		expect(h.subscribeSubs).not.toHaveBeenCalled();
	});

	it('gives up after 55 s and shows the failure with a retry; a late answer does nothing', async () => {
		const root = await open();
		await vi.advanceTimersByTimeAsync(GIVE_UP_AFTER_MS);
		m.redraw.sync();

		expect(root.textContent).toContain('lesson.load_failed');
		expect(root.querySelector('[data-testid="lesson-retry"]')).not.toBeNull();

		h.main = LESSON;
		h.loads[0].resolve();
		await flush();
		m.redraw.sync();

		expect(h.subscribeMain).not.toHaveBeenCalled();
		expect(root.querySelector('.student-stage')).toBeNull();
		expect(root.textContent).toContain('lesson.load_failed');
	});

	it('the retry after the failure starts over and gets in', async () => {
		const root = await open();
		await vi.advanceTimersByTimeAsync(GIVE_UP_AFTER_MS);
		m.redraw.sync();

		(root.querySelector('[data-testid="lesson-retry"]') as HTMLButtonElement).click();
		await flush();
		expect(h.loads).toHaveLength(2);

		h.main = LESSON;
		h.loads[1].resolve();
		await flush();
		m.redraw.sync();

		expect(root.querySelector('.student-stage')).not.toBeNull();
		expect(h.subscribeMain).toHaveBeenCalledTimes(1);
	});

	it("the loading screen's retry at 40 s drops the first attempt for good", async () => {
		await open();
		await vi.advanceTimersByTimeAsync(RETRY_AFTER_MS);
		const { retryEntry } = await import('@/lib/entryProgress');
		retryEntry();
		await flush();
		expect(h.loads).toHaveLength(2);

		h.main = LESSON;
		h.loads[0].resolve();
		await flush();
		expect(h.subscribeMain).not.toHaveBeenCalled();

		h.loads[1].resolve();
		await flush();
		expect(h.subscribeMain).toHaveBeenCalledTimes(1);
		expect(h.subscribeSubs).toHaveBeenCalledTimes(1);
	});
});
