// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import m from 'mithril';
import type { ClassGame, ClassPlan } from '@freedi/shared-types';
import type { PlanRow } from '@/lib/planTree';

/**
 * From a game plan to a game (docs/ia/join-class-start-from-plan.md): the cards on the home, and
 * the start page they lead to.
 */

const h = vi.hoisted(() => ({
	library: { plans: [] as unknown[], lessons: [] as unknown[], ready: true },
	games: [] as unknown[],
	params: {} as Record<string, string>,
	loadFails: false,
	startLesson: vi.fn(() => Promise.resolve('new-game')),
	shared: undefined as unknown,
}));

vi.mock('@/lib/i18n', () => ({ t: (key: string): string => key, getLang: () => 'he' }));
vi.mock('@/lib/sentry', () => ({ captureException: vi.fn() }));
vi.mock('@/lib/user', () => ({ getUserState: () => ({ user: { uid: 'u' } }) }));
vi.mock('@/lib/planLibrary', () => ({
	libraryPlan: () => h.shared,
	readLibrary: () => Promise.resolve(),
}));
vi.mock('@/lib/store', () => ({ setFollowLessonLanguage: vi.fn() }));
vi.mock('@/lib/firebase', () => ({ db: {}, doc: vi.fn(), getDoc: vi.fn() }));
vi.mock('@/lib/removal', () => ({ applyRemoval: vi.fn() }));
vi.mock('@/lib/classroom/api', () => ({}));
vi.mock('@/lib/lesson', () => ({ startLesson: h.startLesson }));
vi.mock('@/lib/classroom/classSizeApi', () => ({ writeClassSizeOnNewLesson: vi.fn() }));
vi.mock('../classSizeActions', () => ({ rememberUnsavedClassSize: vi.fn() }));
vi.mock('@/components/WizColFooter', () => ({ WizColFooter: { view: () => null } }));
vi.mock('../TeacherHomeHeader', () => ({ TeacherHomeHeader: { view: () => null } }));
vi.mock('../ClassDesk', () => ({}));
vi.mock('@/lib/teacherClasses', () => ({
	loadTeacherClasses: () =>
		Promise.resolve([
			{ classId: 'c1', name: 'ט׳2' },
			{ classId: 'c2', name: 'ח׳1' },
		]),
}));
vi.mock('@/lib/teacherLibrary', () => ({
	watchLibrary: (_uid: string, cb: (library: unknown) => void) => {
		cb(h.library);

		return () => undefined;
	},
}));
vi.mock('@/lib/classPlans', () => ({
	activeGames: (games: unknown[]) => games,
	loadGames: () => (h.loadFails ? Promise.reject(new Error('offline')) : Promise.resolve(h.games)),
	loadGameWithTitle: (_plan: string, gameId: string) =>
		Promise.resolve((h.games as ClassGame[]).find((g) => g.gameId === gameId)),
}));

import { StartGame } from '../StartGame';
import { renderStartCard } from '../StartCard';
import { PLAN_KIND, newSnapshotOf, type PlanKind } from '../planKinds';

const activity = (gameId: string, kind: PlanKind, question = 'מה עושים?'): ClassGame => {
	const snapshot = newSnapshotOf(kind, 'he');
	if (question) {
		snapshot.questions = [{ key: 'q', text: question, classRole: 'challenge', order: 0 }];
	}

	return { planId: 'p1', gameId, title: gameId, order: 0, snapshot } as unknown as ClassGame;
};

let root: HTMLElement;
const settle = async (): Promise<void> => {
	for (let i = 0; i < 4; i++) await new Promise((r) => setTimeout(r, 0));
	m.redraw.sync();
};
const open = async (params: Record<string, string> = {}): Promise<void> => {
	h.params = { planId: 'p1', ...params };
	m.mount(root, StartGame);
	await settle();
};
const pressed = (): string[] =>
	[...root.querySelectorAll('.class-form__pill[aria-pressed="true"]')].map(
		(el) => el.textContent ?? '',
	);

beforeEach(() => {
	m.mount(root ?? document.createElement('div'), null);
	vi.restoreAllMocks();
	h.startLesson.mockClear();
	h.startLesson.mockImplementation(() => Promise.resolve('new-game'));
	vi.spyOn(m.route, 'param').mockImplementation(((name: string) => h.params[name]) as never);
	vi.spyOn(m.route, 'set').mockImplementation(() => undefined);
	h.library = { plans: [{ planId: 'p1', title: 'בריונות' }], lessons: [], ready: true };
	h.games = [activity('g1', PLAN_KIND.classic)];
	h.loadFails = false;
	h.shared = undefined;
	root = document.createElement('div');
	document.body.replaceChildren(root);
});

describe('the start page', () => {
	it('asks for the class, not for the activity, when the plan has one', async () => {
		await open();
		expect(root.querySelector('.plan-head__title')?.textContent).toBe('בריונות');
		expect(root.querySelector('[data-activity]')).toBeNull();
		expect(root.querySelector('[data-class="c1"]')).not.toBeNull();
		expect(root.querySelector('[aria-current="step"]')?.textContent).toContain('step_class');
	});

	it('starts the game with the class she came from, and goes to its code', async () => {
		await open({ for: 'c2' });
		expect(pressed()).toEqual(['ח׳1']);
		root.querySelector('form')?.dispatchEvent(new Event('submit', { cancelable: true }));
		await settle();
		expect(h.startLesson).toHaveBeenCalledWith(
			expect.objectContaining({ planId: 'p1', gameId: 'g1', classId: 'c2' }),
		);
		expect(m.route.set).toHaveBeenCalledWith('/t/new-game');
	});

	it('of a plan with several activities asks which, and starts the one chosen', async () => {
		h.games = [activity('g1', PLAN_KIND.classic), activity('g2', PLAN_KIND.classic)];
		await open({ for: 'c1' });
		expect(pressed()).toEqual(['g1', 'ט׳2']);
		root.querySelector<HTMLElement>('[data-activity="g2"]')?.click();
		await settle();
		expect(pressed()).toEqual(['g2', 'ט׳2']);
		root.querySelector('form')?.dispatchEvent(new Event('submit', { cancelable: true }));
		await settle();
		expect(h.startLesson).toHaveBeenCalledWith(expect.objectContaining({ gameId: 'g2' }));
	});

	it('of an unfinished plan says what is missing, and offers no start', async () => {
		h.games = [activity('g1', PLAN_KIND.needs)];
		await open();
		expect(root.querySelector('[data-testid="start-refused"]')).not.toBeNull();
		expect(root.querySelector('[data-action="start-lesson"]')).toBeNull();
	});

	it('starts a plan of the games library, which is not on her own list', async () => {
		h.library.plans = [];
		h.games = [];
		h.shared = {
			plan: { planId: 'p1', title: 'של האדמין' },
			games: [activity('g1', PLAN_KIND.needs), activity('g2', PLAN_KIND.classic)],
		};
		await open({ for: 'c1' });
		expect(root.querySelector('.plan-head__title')?.textContent).toBe('של האדמין');
		root.querySelector('form')?.dispatchEvent(new Event('submit', { cancelable: true }));
		await settle();
		// the unfinished activity is not offered
		expect(h.startLesson).toHaveBeenCalledWith(
			expect.objectContaining({ planId: 'p1', gameId: 'g2' }),
		);
	});

	it('of a plan that is archived or not hers says so', async () => {
		h.library.plans = [{ planId: 'p1', title: 'בריונות', removedAt: 5 }];
		await open();
		expect(root.textContent).toContain('teacher.start.not_found');
		expect(root.querySelector('form')).toBeNull();
	});

	it('offers to try again when the plan cannot be read', async () => {
		h.loadFails = true;
		await open();
		h.loadFails = false;
		root.querySelector<HTMLElement>('.start-game__notice button')?.click();
		await settle();
		expect(root.querySelector('form')).not.toBeNull();
	});

	it('goes back to where she came from', async () => {
		await open({ from: 'planning' });
		expect(root.querySelector('[data-action="back"]')?.getAttribute('href')).toContain('/t/plans');
	});
});

describe('a plan card on the home', () => {
	const row = { planId: 'p1', title: 'בריונות', doc: { planId: 'p1' } as ClassPlan, lessons: [] };
	const draw = (games: ClassGame[] | undefined, classId?: string): HTMLAnchorElement | null => {
		m.render(root, renderStartCard(row as unknown as PlanRow, games, classId));

		return root.querySelector('.plan-row__actions a');
	};

	it('of a ready plan starts a game, with the class she came from', () => {
		const button = draw([activity('g1', PLAN_KIND.classic)], 'c2');
		expect(button?.dataset.action).toBe('play-plan');
		expect(button?.getAttribute('href')).toContain('/t/start/p1?for=c2');
	});

	it('of an unfinished plan leads to the planning, not to a game', () => {
		for (const game of [activity('g1', PLAN_KIND.needs), activity('g1', PLAN_KIND.classic, '')]) {
			const button = draw([game]);
			expect(button?.dataset.action).toBe('finish-plan');
			expect(button?.getAttribute('href')).toContain('/t/plans/p1/games/g1');
			expect(root.querySelector('.plan-row__detail')?.textContent).toBe('classPlan.almost');
		}
	});
});
