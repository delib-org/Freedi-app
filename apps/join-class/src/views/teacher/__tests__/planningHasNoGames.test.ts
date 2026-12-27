// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import m from 'mithril';
import type { ClassGame, ClassPlan } from '@freedi/shared-types';
import { CLASS_GAME_KIND } from '@freedi/shared-types';
import type { ClassLessonEntry } from '@/lib/joinSubscriptions';

/**
 * Planning is for planning (docs/ia/join-class-game-planning.md 5, decision of 2026-12-21): no
 * screen of "תכנון משחק" leads into a game that was opened with a class.
 */

const h = vi.hoisted(() => ({
	library: { plans: [] as unknown[], lessons: [] as unknown[], ready: true },
	games: [] as unknown[],
	params: {} as Record<string, string>,
	saveFailed: false,
}));

vi.mock('@/lib/i18n', () => ({ t: (key: string): string => key, getLang: () => 'he' }));
vi.mock('@/lib/sentry', () => ({ captureException: vi.fn() }));
vi.mock('@/lib/user', () => ({
	getUserState: () => ({ user: { uid: 'u' } }),
	onBeforeSignOut: vi.fn(),
}));
vi.mock('@/lib/store', () => ({ setFollowLessonLanguage: vi.fn() }));
vi.mock('@/lib/teacherAccess', () => ({ claimInvitations: vi.fn() }));
vi.mock('@/lib/firebase', () => ({ db: {}, doc: vi.fn(), getDoc: vi.fn() }));
vi.mock('@/lib/removal', () => ({ applyRemoval: vi.fn() }));
vi.mock('@/lib/classroom/api', () => ({
	classPlanLibrary: () => Promise.resolve({ plans: [] }),
}));
vi.mock('@/components/WizColFooter', () => ({ WizColFooter: { view: () => null } }));
vi.mock('../TeacherHomeHeader', () => ({ TeacherHomeHeader: { view: () => null } }));
vi.mock('../ClassDesk', () => ({ renderArchivedClassRows: () => [] }));
vi.mock('@/lib/teacherLibrary', () => ({
	watchLibrary: (_uid: string, cb: (library: unknown) => void) => {
		cb(h.library);

		return () => undefined;
	},
}));
vi.mock('@/lib/classPlans', () => ({
	activeGames: (games: ClassGame[]) => games.filter((g) => typeof g.removedAt !== 'number'),
	loadGames: () => Promise.resolve(h.games),
	subscribeToGames: (_plan: string, _uid: string, cb: (games: unknown[]) => void) => {
		cb(h.games);

		return () => undefined;
	},
}));
vi.mock('../planController', () => ({
	flushAll: () => Promise.resolve(),
	hasAnyError: () => h.saveFailed,
	isFlushing: () => false,
}));

import { PlanOverview } from '../PlanOverview';
import { PlansHome } from '../PlansHome';
import { renderEditorBar } from '../needsEditor/EditorBar';
import { PLAN_KIND, newSnapshotOf } from '../planKinds';
import { planStateOf, type PlanState } from '../planReadinessView';

const plan = {
	planId: 'p1',
	title: 'המגרש',
	ownerUid: 'u',
	createdAt: 1,
	lastUpdate: 1,
} as ClassPlan;

const activity = (gameId: string): ClassGame =>
	({
		planId: 'p1',
		gameId,
		title: gameId,
		order: 0,
		ownerUid: 'u',
		createdAt: 1,
		lastUpdate: 1,
		snapshot: newSnapshotOf(PLAN_KIND.needs, 'he'),
	}) as ClassGame;

const run = (id: string, over: Partial<ClassLessonEntry> = {}): ClassLessonEntry => ({
	id,
	title: 'המגרש',
	openedInClass: 1,
	createdAt: 1,
	status: 'live',
	stepIndex: 2,
	stepCount: 9,
	gameKind: CLASS_GAME_KIND.needs,
	link: {
		planId: 'p1',
		gameId: 'g1',
		classId: 'c1',
		className: 'ט2',
		lessonName: '',
		extraTitle: '',
		legacy: false,
	},
	...over,
});

const runs = [
	run('live'),
	run('ended', { status: 'ended' }),
	run('old', { link: { ...run('old').link, planId: 'old', gameId: 'old', legacy: true } }),
];

let root: HTMLElement;

const settle = async (): Promise<void> => {
	for (let i = 0; i < 3; i++) await new Promise((r) => setTimeout(r, 0));
	m.redraw.sync();
};

/** Every address the screen offers, whatever it is drawn as. */
const links = (): string[] =>
	[...root.querySelectorAll('a[href]')].map((a) =>
		(a.getAttribute('href') ?? '').replace(/^#!/, ''),
	);

const leadsToAGame = (href: string): boolean =>
	runs.some(({ id }) => href === `/t/${id}` || href.startsWith(`/t/${id}/`));

beforeEach(() => {
	vi.restoreAllMocks();
	vi.spyOn(m.route, 'param').mockImplementation(((name: string) => h.params[name]) as never);
	vi.spyOn(m.route, 'set').mockImplementation(() => undefined);
	h.library = { plans: [plan], lessons: runs, ready: true };
	h.games = [activity('g1')];
	h.params = {};
	h.saveFailed = false;
	root = document.createElement('div');
});

describe('"תכנון משחק"', () => {
	it('a card and its one button open the editor; the games played are a plain fact', async () => {
		m.mount(root, PlansHome);
		await settle();
		const row = root.querySelector('[data-plan="p1"]');
		const hrefs = [...(row?.querySelectorAll('a') ?? [])].map((a) => a.getAttribute('href') ?? '');

		expect(hrefs).toHaveLength(2);
		for (const href of hrefs) expect(href).toContain('/t/plans/p1/games/g1');
		expect(links().filter(leadsToAGame)).toEqual([]);
		expect(root.querySelector('[data-action="add-lesson"], [data-action="new-lesson"]')).toBeNull();
	});

	it('an old game that no plan stands behind is not listed', async () => {
		m.mount(root, PlansHome);
		await settle();
		expect(root.querySelector('[data-plan="old"]')).toBeNull();
	});
});

describe('the page of a plan', () => {
	beforeEach(() => {
		h.params = { planId: 'p1' };
	});

	it('goes on to the editor of its one activity, without a step in the history', async () => {
		m.mount(root, PlanOverview);
		await settle();
		expect(m.route.set).toHaveBeenCalledWith('/t/plans/p1/games/g1', undefined, { replace: true });
	});

	it('lists several activities to edit, and no game', async () => {
		h.games = [activity('g1'), activity('g2')];
		m.mount(root, PlanOverview);
		await settle();
		expect(m.route.set).not.toHaveBeenCalled();
		expect(root.querySelectorAll('[data-action="edit-plan"]')).toHaveLength(2);
		expect(root.querySelector('[data-action="new-game"]')).not.toBeNull();
		expect(links().filter(leadsToAGame)).toEqual([]);
	});

	it('of an old game with no plan is "משחקים"', async () => {
		h.params = { planId: 'old' };
		h.games = [];
		m.mount(root, PlanOverview);
		await settle();
		expect(m.route.set).toHaveBeenCalledWith('/t', undefined, { replace: true });
	});
});

describe('the end of the editor', () => {
	const ready: PlanState = { applies: true, ready: true, missing: 0, lines: [] };
	const draw = (state: PlanState, archived = false): void => {
		m.mount(root, {
			view: () => renderEditorBar({ step: 'times', planId: 'p1', gameId: 'g1', state, archived }),
		});
	};
	const press = async (action: string): Promise<void> => {
		root.querySelector<HTMLElement>(`[data-action="${action}"]`)?.click();
		await settle();
	};

	it('of a ready plan leads to the start page, whose way back is planning', async () => {
		draw(ready);
		await press('play-plan');
		expect(m.route.set).toHaveBeenCalledWith('/t/start/p1?game=g1&from=planning');
	});

	it('stays when something could not be saved', async () => {
		h.saveFailed = true;
		draw(ready);
		await press('play-plan');
		expect(m.route.set).not.toHaveBeenCalled();
	});

	it('of a plan that lacks something goes on planning, and offers no game', () => {
		draw(planStateOf('המגרש', newSnapshotOf(PLAN_KIND.needs, 'he')));
		expect(root.querySelector('[data-action="play-plan"]')).toBeNull();
		expect(root.querySelector('[data-action="continue-plan"]')).not.toBeNull();
	});

	it.each([
		['ready', ready, 'play-plan'],
		['lacking', planStateOf('המגרש', newSnapshotOf(PLAN_KIND.needs, 'he')), 'continue-plan'],
	])('of a %s plan has one gold button, "סיום ושמירה"', (_, state, beside) => {
		draw(state);
		const gold = [...root.querySelectorAll<HTMLElement>('.btn--gold')];
		expect(gold.map((button) => button.dataset.action)).toEqual(['finish-plan']);
		expect(root.querySelector(`[data-action="${beside}"]`)?.className).toContain('btn--secondary');
	});

	it('of an archived plan offers no game', () => {
		draw(ready, true);
		expect(root.querySelector('[data-action="play-plan"]')).toBeNull();
		expect(root.querySelector('[data-action="finish-plan"]')).not.toBeNull();
	});
});
