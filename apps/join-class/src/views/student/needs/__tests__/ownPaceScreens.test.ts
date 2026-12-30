// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import m from 'mithril';
import { NEEDS_DEFAULT_SECONDS } from '@freedi/shared-types';
import type { ClassNeedsGame, ClassTable, Statement, TablePace } from '@freedi/shared-types';

const world = vi.hoisted(() => ({
	docs: {} as Record<string, Record<string, unknown> | undefined>,
	updateDoc: vi.fn<(...args: unknown[]) => Promise<void>>(async () => undefined),
	student: vi.fn(),
}));
vi.mock('@/lib/firebase', () => ({
	db: {},
	doc: (_db: unknown, collection: string, id: string) => `${collection}/${id}`,
	setDoc: vi.fn(async () => undefined),
	updateDoc: world.updateDoc,
	deleteField: () => 'DELETED',
}));
vi.mock('@/lib/resilientListeners', async (original) => ({
	...(await original<typeof import('@/lib/resilientListeners')>()),
	resilientOnSnapshot: (_kind: string, path: string, onNext: (snap: unknown) => void) => {
		onNext({ exists: () => Boolean(world.docs[path]), data: () => world.docs[path] });

		return () => undefined;
	},
}));
vi.mock('@/lib/sentry', () => ({ captureException: vi.fn() }));
vi.mock('@/lib/user', async (original) => ({
	...(await original<typeof import('@/lib/user')>()),
	getUserState: () => ({ user: { uid: 'me' } }),
}));
vi.mock('@/lib/needs/api', () => ({
	classNeedsStudent: world.student,
	classNeedsTeacher: vi.fn(),
}));
vi.mock('../../c2/rosterWatch', () => ({
	watchTableRoster: () => ({
		subs: [{ userId: 'dana', user: { displayName: 'Dana' } }],
		ready: true,
		sync: () => undefined,
		stop: () => undefined,
	}),
}));

import { classState } from '@/lib/classroom/classState';
import { t } from '@/lib/i18n';
import { gameAt } from '@/lib/needs/__tests__/gameFixture';
import { digitsOf } from '@/lib/needs/clockView';
import { needsStore } from '@/lib/needs/gameListeners';
import { mountSmoke } from '@/views/__tests__/mountSmoke';
import type { Mounted } from '@/views/__tests__/mountSmoke';
import { MyNeed } from '../steps/MyNeed';
import { OurProposal } from '../steps/OurProposal';

const TABLE = 'main1--1';
const main = { statementId: 'main1', statementSettings: {} } as unknown as Statement;
/** Step and part indexes of the default game. */
const [NEEDS_STEP, PROPOSAL_STEP] = [4, 6];
const [EXPLAIN, ROUND, WRITE] = [0, 1, 2];

let mounted: Mounted;
let game: ClassNeedsGame;

const find = <T extends HTMLElement>(id: string): T | null =>
	mounted.root.querySelector<T>(`[data-testid="${id}"]`);
const text = (): string => mounted.root.textContent ?? '';
const pass = async (ms = 0): Promise<void> => {
	await vi.advanceTimersByTimeAsync(ms);
	mounted.redraw();
};

/** The class at a part, entered now, and the screen of the step. */
function show(screen: typeof MyNeed, step: number, part: number): void {
	const now = Date.now();
	const base = gameAt(step, part);
	game = {
		...base,
		stepEnteredAt: 1,
		clock: { ...base.clock, partStartedAt: now, endsAt: now + base.clock.plannedMs },
	};
	needsStore.game = game;
	if (!mounted) mounted = mountSmoke(() => m(screen, { main, game }));
	mounted.redraw();
}

function seat(pace?: Partial<TablePace>, change: Partial<ClassTable> = {}): void {
	classState.table = {
		tableId: TABLE,
		mainId: 'main1',
		n: 1,
		nameIndex: 0,
		memberUids: ['me', 'dana'],
		...(pace
			? { pace: { visit: 1, partIndex: ROUND, spokenUids: [], fromMs: Date.now(), ...pace } }
			: {}),
		...change,
	} as unknown as ClassTable;
	mounted?.redraw();
}

beforeEach(() => {
	vi.useFakeTimers();
	localStorage.clear();
	world.docs = {};
	world.updateDoc.mockClear();
	world.student.mockReset().mockResolvedValue({ ok: true, seq: 1 });
	seat();
});
afterEach(() => {
	mounted.unmount();
	mounted = undefined as unknown as Mounted;
	vi.useRealTimers();
	classState.table = null;
	needsStore.game = null;
});

describe('"need or solution?"', () => {
	it('shows the thought and the example, a paragraph for each line', () => {
		show(MyNeed, NEEDS_STEP, EXPLAIN);
		expect(find('needs-explain')?.textContent).toContain(t('needs.explain.body'));
		expect(mounted.root.querySelectorAll('.needs-explain__example').length).toBeGreaterThan(0);
	});
});

describe('the round of a group that takes turns by a press', () => {
	const open = (): void => show(MyNeed, NEEDS_STEP, ROUND);
	const press = async (id: string): Promise<void> => {
		find(id)!.click();
		await pass();
	};

	it('gives nobody a turn, and asks who starts after a while', async () => {
		open();
		expect(find('floor-take')?.textContent).toBe(t('needs.round.take'));
		expect(find('needs-speaker')?.textContent).not.toContain(t('needs.round.who_starts'));
		await pass(16_000);
		expect(find('needs-speaker')?.textContent).toContain(t('needs.round.who_starts'));
		expect(world.student).not.toHaveBeenCalled();
	});

	it('turns the same button into "I have finished", which a double tap cannot press', async () => {
		open();
		const button = find('floor-take')!;
		await press('floor-take');
		expect(world.student).toHaveBeenCalledWith({
			action: 'takeFloor',
			mainId: 'main1',
			tableId: TABLE,
			partIndex: ROUND,
		});
		seat({ speakerUid: 'me' });
		expect(find('floor-finish')).toBe(button);
		expect(button.textContent).toBe(t('turn.finish'));
		button.click();
		expect(world.student).toHaveBeenCalledTimes(1);
		await pass(1_100);
		await press('floor-finish');
		expect(world.student).toHaveBeenLastCalledWith(expect.objectContaining({ action: 'endTurn' }));
	});

	it('holds against a double tap while the clock is stopped, and only for a moment', async () => {
		open();
		needsStore.game!.clock.state = 'stopped';
		needsStore.game!.clock.stoppedAt = Date.now();
		await press('floor-take');
		seat({ speakerUid: 'me' });
		find('floor-finish')!.click();
		expect(world.student).toHaveBeenCalledTimes(1);
		await pass(1_100);
		await press('floor-finish');
		expect(world.student).toHaveBeenLastCalledWith(expect.objectContaining({ action: 'endTurn' }));
	});

	it('shows who speaks and who has spoken, and lets the others give up their turn', async () => {
		open();
		seat({ speakerUid: 'dana' });
		expect(find('needs-speaker')?.textContent).toContain(
			t('proposals.talk.speaking', { name: 'Dana' }),
		);
		expect(find<HTMLButtonElement>('floor-take')?.disabled).toBe(true);
		await press('floor-skip');
		expect(world.student).toHaveBeenCalledWith(expect.objectContaining({ action: 'skipTurn' }));
		seat({ spokenUids: ['dana'] });
		expect(text()).toContain(t('needs.round.state.done'));
		expect(find<HTMLButtonElement>('floor-take')?.disabled).toBe(false);
	});

	it('says beside the button that a press failed, not that someone was faster', async () => {
		open();
		world.student.mockResolvedValueOnce({ ok: false, reason: 'floor-taken' });
		await press('floor-take');
		expect(mounted.root.querySelector('[role="alert"]')).toBeNull();
		world.student.mockRejectedValueOnce(new Error('offline'));
		await press('floor-take');
		expect(mounted.root.querySelector('.needs-floor [role="alert"]')?.textContent).toBe(
			t('turn.action_failed'),
		);
		expect(find<HTMLButtonElement>('floor-take')?.disabled).toBe(false);
	});

	it('goes on to writing when the last turn runs out, with no write', async () => {
		open();
		seat({ spokenUids: ['dana'], speakerUid: 'me' });
		expect(find('need-text')).toBeNull();
		await pass(game.plan.rules.speakSeconds * 1_000 + 500);
		expect(find('need-text')).not.toBeNull();
	});
});

describe('a group that writes before the class', () => {
	const allSpoke = { spokenUids: ['me', 'dana'] };
	const clock = (): string => find('needs-clock')?.textContent ?? '';

	it('has the time to the end of the class’s writing on its clock', () => {
		seat(allSpoke);
		show(MyNeed, NEEDS_STEP, ROUND);
		const [, round, write] = gameAt(NEEDS_STEP, ROUND).plan.steps[NEEDS_STEP].parts;
		expect(clock()).toContain(digitsOf(round.seconds + write.seconds));
	});

	it('keeps its text and its cursor when the class catches up', () => {
		seat(allSpoke);
		show(MyNeed, NEEDS_STEP, ROUND);
		const box = find<HTMLTextAreaElement>('need-text')!;
		box.focus();
		box.value = 'to rest';
		box.dispatchEvent(new Event('input'));
		mounted.redraw();
		show(MyNeed, NEEDS_STEP, WRITE);
		expect(find('need-text')).toBe(box);
		expect(box.value).toBe('to rest');
		expect(document.activeElement).toBe(box);
	});

	it('writes the group’s proposal, saved while the class is still in the round', async () => {
		world.docs[`classGroupProposals/${TABLE}`] = {
			mainId: 'main1',
			tableId: TABLE,
			draftAt: Date.now(),
			draftBy: 'me',
		};
		const stepEnteredAt = 1;
		seat(allSpoke, { writerUid: 'me', writerFromMs: Date.now(), writerVisit: stepEnteredAt });
		classState.table!.pace!.partIndex = 0;
		show(OurProposal, PROPOSAL_STEP, 0);
		const box = find<HTMLTextAreaElement>('ours-text')!;
		box.focus();
		box.value = 'A garden';
		box.dispatchEvent(new Event('input'));
		await pass(3_500);
		expect(world.updateDoc).toHaveBeenCalled();
		show(OurProposal, PROPOSAL_STEP, 1);
		expect(find('ours-text')).toBe(box);
		expect(box.value).toBe('A garden');
		expect(document.activeElement).toBe(box);
		expect(clock()).toContain(digitsOf(NEEDS_DEFAULT_SECONDS.groupWrite));
	});
});
