// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import m from 'mithril';

/** The games library on the teacher's screens (docs/ia/join-class-plan-library.md). */

const h = vi.hoisted(() => ({
	answer: vi.fn(),
	ensurePlan: vi.fn(() => Promise.resolve()),
	writeGame: vi.fn(() => Promise.resolve()),
}));

vi.mock('@/lib/i18n', () => ({ t: (key: string): string => key, getLang: () => 'he' }));
vi.mock('@/lib/sentry', () => ({ captureException: vi.fn() }));
vi.mock('@/lib/user', () => ({
	getUserState: () => ({ user: { uid: 'noa' } }),
	onBeforeSignOut: () => () => undefined,
}));
vi.mock('@/lib/firebase', () => ({ db: {} }));
vi.mock('@/lib/removal', () => ({ applyRemoval: vi.fn() }));
vi.mock('@/lib/classroom/api', () => ({ classPlanLibrary: h.answer }));
vi.mock('@/lib/classPlans', () => ({ ensurePlan: h.ensurePlan, writeGame: h.writeGame }));

import { readLibrary } from '@/lib/planLibrary';
import { LIBRARY_ON_HOME, PlanLibrary, type LibraryAttrs } from '../PlanLibrary';
import { PLAN_KIND, newSnapshotOf } from '../planKinds';

const shared = (planId: string, ready = true) => {
	const snapshot = newSnapshotOf(ready ? PLAN_KIND.classic : PLAN_KIND.needs, 'he');
	if (ready) snapshot.questions = [{ key: 'q', text: 'מה?', classRole: 'challenge', order: 0 }];

	return {
		planId,
		title: planId,
		lastUpdate: 5,
		games: [{ gameId: `${planId}-g`, title: planId, order: 0, snapshot }],
	};
};

let root: HTMLElement;
const settle = async (): Promise<void> => {
	for (let i = 0; i < 4; i++) await new Promise((r) => setTimeout(r, 0));
	m.redraw.sync();
};
async function show(plans: unknown[], attrs: Partial<LibraryAttrs> = {}): Promise<void> {
	h.answer.mockResolvedValue({ plans });
	await readLibrary();
	m.mount(root, { view: () => m(PlanLibrary, { lessons: [], ...attrs }) });
}
const cards = (): (string | null)[] =>
	[...root.querySelectorAll('[data-library-plan]')].map((el) =>
		el.getAttribute('data-library-plan'),
	);

beforeEach(() => {
	h.ensurePlan.mockClear();
	h.writeGame.mockReset();
	h.writeGame.mockResolvedValue(undefined);
	vi.spyOn(m.route, 'set').mockImplementation(() => undefined);
	root = document.createElement('div');
	document.body.replaceChildren(root);
});

describe('the games library', () => {
	it('says it could not be read, and reads again', async () => {
		h.answer.mockRejectedValueOnce(new Error('offline'));
		await readLibrary();
		m.mount(root, { view: () => m(PlanLibrary, { lessons: [] }) });
		h.answer.mockResolvedValue({ plans: [shared('a')] });
		root.querySelector<HTMLElement>('[data-testid="library-failed"] button')?.click();
		await settle();
		expect(cards()).toEqual(['a']);
	});

	it('is not there when the admins made nothing', async () => {
		await show([]);
		expect(root.textContent).toBe('');
	});

	it('in planning shows every plan, the ready ones first; an unfinished one can only be copied', async () => {
		await show([shared('half', false), shared('a')]);
		expect(cards()).toEqual(['a', 'half']);
		expect(root.querySelectorAll('[data-action="copy-plan"]')).toHaveLength(2);
		expect(root.querySelectorAll('[data-action="play-plan"]')).toHaveLength(1);
	});

	it('on the home shows only what can start, the first few, with a way to the rest', async () => {
		const many = Array.from({ length: LIBRARY_ON_HOME + 1 }, (_, i) => shared(`p${i}`));
		await show([shared('half', false), ...many], { onHome: true });
		expect(cards()).toEqual(many.slice(0, LIBRARY_ON_HOME).map((plan) => plan.planId));
		expect(root.querySelector('[data-action="all-library"]')).not.toBeNull();
	});

	it('copies the plan as her own and opens it; a retry makes no second copy', async () => {
		await show([shared('a')]);
		h.writeGame.mockRejectedValueOnce(new Error('offline'));
		const press = async (): Promise<void> => {
			root.querySelector<HTMLElement>('[data-action="copy-plan"]')?.click();
			await settle();
		};
		await press();
		expect(root.textContent).toContain('classPlan.library.copy_failed');
		await press();
		const [first, second] = h.ensurePlan.mock.calls as unknown as string[][];
		expect(second).toEqual(first);
		expect(first.slice(1)).toEqual(['a', 'noa']);
		expect(first[0]).not.toBe('a');
		expect(h.writeGame).toHaveBeenLastCalledWith(
			expect.objectContaining({ planId: first[0], ownerUid: 'noa', title: 'a' }),
		);
		expect(m.route.set).toHaveBeenCalledWith(
			expect.stringContaining(`/t/plans/${first[0]}/games/`),
		);
	});
});
