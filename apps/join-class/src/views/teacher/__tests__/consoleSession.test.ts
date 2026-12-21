// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Statement } from '@freedi/shared-types';

/** The lesson in memory, and the one the server would answer with. */
const lessons = vi.hoisted(() => ({
	cached: null as { statementId: string } | null,
	stored: null as { statementId: string } | null,
}));
const spies = vi.hoisted(() => ({
	ensureClassCode: vi.fn(async () => '123456'),
	fillDefaultClassSize: vi.fn(async () => 40),
	markOpenedInClass: vi.fn(async () => undefined),
	watchClass: vi.fn(() => () => undefined),
	subscribe: vi.fn(() => () => undefined),
}));

vi.mock('@/lib/user', () => ({
	ensureUser: vi.fn(async () => undefined),
	getUserState: () => ({ user: { uid: 'teacher', displayName: 'T' } }),
}));
vi.mock('@/lib/store', () => ({
	getMainStatement: () => lessons.cached as Statement | null,
	loadMainStatement: vi.fn(async () => {
		lessons.cached = lessons.stored;
	}),
	subscribeMainStatement: spies.subscribe,
	subscribeSubQuestions: spies.subscribe,
}));
vi.mock('@/lib/admin', () => ({ checkAdminStatus: vi.fn(), isAdmin: () => true }));
vi.mock('@/lib/lesson', () => ({ ensureClassCode: spies.ensureClassCode }));
vi.mock('@/lib/joinSubscriptions', () => ({ markOpenedInClass: spies.markOpenedInClass }));
vi.mock('@/lib/classroom/classState', () => ({ watchClass: spies.watchClass }));
vi.mock('@/lib/classroom/languageFlags', () => ({ watchLanguageFlags: spies.subscribe }));
vi.mock('@/lib/classroom/seatClaims', () => ({ watchSeatClaims: spies.subscribe }));
vi.mock('@/lib/classroom/classSizeApi', () => ({
	fillDefaultClassSize: spies.fillDefaultClassSize,
}));
vi.mock('@/lib/sentry', () => ({ captureException: vi.fn() }));
vi.mock('@/lib/i18n', () => ({ t: (key: string) => key }));
vi.mock('../consoleState', () => ({
	act: vi.fn(),
	consoleState: {},
	resetConsoleState: vi.fn(),
	stopWatchingOptions: vi.fn(),
}));
vi.mock('../classSizeActions', () => ({
	hasUnsavedClassSize: () => false,
	showUnsavedClassSize: vi.fn(),
}));
vi.mock('../actFor/actForState', () => ({ stopActFor: vi.fn() }));

import { releaseConsole, retainConsole, session } from '../consoleSession';

const LESSON = { statementId: 'lesson1', creatorId: 'teacher' };

describe('opening the console', () => {
	beforeEach(() => {
		vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
		vi.clearAllMocks();
	});

	afterEach(() => {
		releaseConsole();
		vi.runOnlyPendingTimers();
		vi.useRealTimers();
	});

	it('fails, and writes nothing, for a deleted lesson that is still in memory (Sentry FREEDI-APP-3S)', async () => {
		lessons.cached = LESSON;
		lessons.stored = null;

		retainConsole('lesson1');
		await vi.waitFor(() => expect(session.status).not.toBe('loading'));

		expect(session.status).toBe('failed');
		expect(spies.markOpenedInClass).not.toHaveBeenCalled();
		expect(spies.ensureClassCode).not.toHaveBeenCalled();
		expect(spies.fillDefaultClassSize).not.toHaveBeenCalled();
		expect(spies.watchClass).not.toHaveBeenCalled();
	});

	it('fails when the lesson is deleted while it opens', async () => {
		lessons.cached = null;
		lessons.stored = LESSON;
		spies.ensureClassCode.mockImplementationOnce(async () => {
			lessons.stored = null;

			return '123456';
		});

		retainConsole('lesson1');
		await vi.waitFor(() => expect(session.status).not.toBe('loading'));

		expect(session.status).toBe('failed');
		expect(spies.fillDefaultClassSize).not.toHaveBeenCalled();
		expect(spies.watchClass).not.toHaveBeenCalled();
	});

	it('opens a lesson that exists', async () => {
		lessons.cached = LESSON;
		lessons.stored = LESSON;

		retainConsole('lesson1');
		await vi.waitFor(() => expect(session.status).not.toBe('loading'));

		expect(session.status).toBe('ready');
		expect(spies.watchClass).toHaveBeenCalledWith('lesson1', 'teacher');
	});
});
