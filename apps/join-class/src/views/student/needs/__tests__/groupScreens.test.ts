// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import m from 'mithril';
import type {
	ClassNeedsGame,
	ClassTable,
	Statement,
	StatementSubscription,
} from '@freedi/shared-types';

vi.mock('@/lib/firebase', () => ({ db: {}, doc: vi.fn() }));
vi.mock('@/lib/resilientListeners', async (original) => ({
	...(await original<typeof import('@/lib/resilientListeners')>()),
	resilientOnSnapshot: () => () => undefined,
}));
vi.mock('@/lib/sentry', () => ({ captureException: vi.fn() }));
vi.mock('@/lib/needs/readiness', () => ({ markPhoneReady: vi.fn() }));
vi.mock('@/lib/classroom/studentWrites', () => ({
	setMySide: vi.fn(),
	ensureMemberSubscription: vi.fn(),
}));
vi.mock('@/lib/user', async (original) => ({
	...(await original<typeof import('@/lib/user')>()),
	getUserState: () => ({ user: { uid: 'me' } }),
}));
vi.mock('../../c2/rosterWatch', () => ({
	watchTableRoster: () => ({
		subs: [
			{ userId: 'me', user: { displayName: 'Maya' } },
			{ userId: 'dana', user: { displayName: 'Dana' } },
		],
		ready: true,
		sync: vi.fn(),
		stop: vi.fn(),
	}),
}));
const classNeedsStudent = vi.hoisted(() => vi.fn());
vi.mock('@/lib/needs/api', () => ({ classNeedsStudent, classNeedsTeacher: vi.fn() }));

import { classState } from '@/lib/classroom/classState';
import { t } from '@/lib/i18n';
import { gameAt, questionsGameAt, clockTurns } from '@/lib/needs/__tests__/gameFixture';
import { needsStore } from '@/lib/needs/gameListeners';
import { mountSmoke } from '@/views/__tests__/mountSmoke';
import type { Mounted } from '@/views/__tests__/mountSmoke';
import { NeedsStage } from '../NeedsStage';
import { SEATED_CARD_MS, SEAT_GRACE_MS } from '../lateSeat';
import { prefetchGame } from '../prefetch';
import { NO_GROUP_AFTER_MS } from '../steps/Group';

const main = { statementId: 'main1', statementSettings: {} } as unknown as Statement;
const TABLE = 'main1--2';
const groups = [{ tableId: TABLE, n: 2, nameIndex: 0, size: 2 }];
const table = { tableId: TABLE, n: 2, nameIndex: 0, memberUids: ['me', 'dana'] } as ClassTable;

describe('the phone of a student in a group', () => {
	let mounted: Mounted;
	const text = (): string => mounted.root.textContent ?? '';
	const find = (id: string): HTMLElement | null =>
		mounted.root.querySelector(`[data-testid="${id}"]`);
	const show = (step: number, part = 0, change: Partial<ClassNeedsGame> = {}): void => {
		const now = Date.now();
		const game = gameAt(step, part, { groups, enteredAt: now, ...change });
		needsStore.game = {
			...game,
			clock: {
				...game.clock,
				partStartedAt: now,
				endsAt: now + game.clock.plannedMs,
			},
		};
		mounted.redraw();
	};
	const seat = (tableId: string | undefined, change: Partial<StatementSubscription> = {}): void => {
		classState.mySubscription = { userId: 'me', tableId, ...change } as StatementSubscription;
		classState.table = tableId ? table : null;
	};
	const passes = async (ms: number): Promise<void> => {
		await vi.advanceTimersByTimeAsync(ms);
		mounted.redraw();
	};
	/** "No, I just came in": the question every late arrival is asked first. */
	const comesAsNew = async (): Promise<void> => {
		find('return-no')?.click();
		await passes(0);
	};

	beforeEach(async () => {
		await prefetchGame();
		vi.useFakeTimers();
		classNeedsStudent.mockReset().mockResolvedValue({ ok: true, seq: 1 });
		classState.mySide = null;
		Object.assign(needsStore, {
			mainId: 'main1',
			game: null,
			live: true,
			waitingSince: Date.now(),
		});
		mounted = mountSmoke(() => m(NeedsStage, { main }));
	});
	afterEach(() => {
		mounted.unmount();
		vi.useRealTimers();
		seat(undefined);
	});

	it('shows the group, its table and its people, and keeps them on the badge', () => {
		seat(TABLE);
		show(3);
		expect(find('needs-group')?.textContent).toContain('Dana');
		expect(find('needs-badge')?.textContent).toContain(t('table.number', { n: 2 }));
		show(4, 1);
		expect(find('needs-badge')?.textContent).toContain(t('table.number', { n: 2 }));
	});

	it('says that the class is being divided, and after a while that the teacher sees it', async () => {
		seat(undefined);
		show(3, 0, { groups: [] });
		expect(find('needs-no-group')?.textContent).toBe(t('needs.group.dealing'));
		await passes(NO_GROUP_AFTER_MS);
		expect(find('needs-no-group')?.textContent).toContain(t('needs.group.none'));
		expect(classNeedsStudent).not.toHaveBeenCalled();
	});

	it('tells whose minute it is, and sends nothing while the round runs', async () => {
		seat(TABLE);
		show(4, 1, { plan: clockTurns(gameAt(4, 1)).plan });
		expect(find('needs-speaker')?.textContent).toContain(t('turn.answer_mine'));
		await passes(61_000);
		expect(find('needs-speaker')?.textContent).toContain(
			t('needs.round.ready_other', { name: 'Dana' }),
		);
		expect(find('needs-speaker')?.classList).toContain('needs-speaker--ready');
		await passes(5_000);
		expect(find('needs-speaker')?.textContent).toContain(
			t('proposals.talk.speaking', { name: 'Dana' }),
		);
		await passes(60_000);
		expect(find('needs-speaker')?.textContent).toContain(t('needs.round.all_spoke'));
		expect(classNeedsStudent).not.toHaveBeenCalled();
		show(4, 2);
		expect(find('needs-speaker')).toBeNull();
	});

	it('a phone whose seat comes a moment after the groups never sees the late path', async () => {
		seat(undefined, { sidePickedAt: 1 });
		show(3);
		await passes(SEAT_GRACE_MS - 500);
		seat(TABLE);
		await passes(1_000);
		expect(find('needs-group')).not.toBeNull();
		expect(classNeedsStudent).not.toHaveBeenCalled();
	});

	it('a latecomer who was here already asks the teacher and takes no seat of their own', async () => {
		seat(undefined, { user: { uid: 'me', displayName: 'Maya' } } as never);
		show(4, 1);
		await passes(SEAT_GRACE_MS);
		expect(text()).toContain(t('needs.return.ask'));
		expect(classNeedsStudent).not.toHaveBeenCalled();
		find('return-yes')?.click();
		await passes(0);
		expect(classNeedsStudent).toHaveBeenCalledExactlyOnceWith({
			action: 'askReturn',
			mainId: 'main1',
			name: 'Maya',
		});
		expect(find('return-waiting')).not.toBeNull();
		await passes(30_000);
		expect(classNeedsStudent).toHaveBeenCalledOnce();
		find('return-other')?.click();
		await passes(0);
		find('late-join')?.click();
		await passes(0);
		expect(classNeedsStudent).toHaveBeenLastCalledWith(
			expect.objectContaining({ action: 'lateJoin' }),
		);
	});

	it('a latecomer answers one question, is asked again for until seated, and reads where', async () => {
		seat(undefined);
		show(4, 1);
		await passes(SEAT_GRACE_MS);
		await comesAsNew();
		classNeedsStudent.mockResolvedValueOnce({ ok: false, reason: 'not-now' });
		find('late-join')?.click();
		await passes(0);
		expect(classNeedsStudent).toHaveBeenCalledExactlyOnceWith({
			action: 'lateJoin',
			mainId: 'main1',
			side: 50,
		});
		expect(text()).toContain(t('needs.late.retry'));
		await passes(3_000);
		expect(classNeedsStudent).toHaveBeenCalledTimes(2);
		seat(TABLE);
		await passes(0);
		expect(find('needs-group')?.textContent).toContain(t('needs.late.seated'));
		await passes(SEATED_CARD_MS);
		expect(find('needs-speaker')).not.toBeNull();
		await passes(30_000);
		expect(classNeedsStudent).toHaveBeenCalledTimes(2);
	});

	it('a latecomer who already chose is not asked, and the card goes on a tap', async () => {
		seat(undefined, { sidePickedAt: 1 });
		show(6);
		await passes(SEAT_GRACE_MS);
		await comesAsNew();
		expect(classNeedsStudent).toHaveBeenCalledExactlyOnceWith({
			action: 'lateJoin',
			mainId: 'main1',
		});
		seat(TABLE);
		mounted.redraw();
		find('late-done')?.click();
		mounted.redraw();
		expect(find('needs-speaker')).not.toBeNull();
	});

	it('a latecomer after the pick answers for the side and for the needs, then gets a seat', async () => {
		seat(undefined);
		const needs = [1, 2].map((n) => ({ needId: `n${n}`, text: `Need ${n}`, sourceCount: 1 }));
		show(6, 0, { needs, needsState: 'frozen', needsVersion: 1 });
		await passes(SEAT_GRACE_MS);
		await comesAsNew();
		expect(text()).toContain(t('needs.late.lead_two'));
		find('late-join')?.click();
		await passes(0);
		expect(classNeedsStudent).not.toHaveBeenCalled();
		const pick = (row: number): void => {
			mounted.root.querySelectorAll<HTMLElement>('[data-testid="need-row"]')[row].click();
			mounted.redraw();
		};
		pick(1);
		expect(find('late-picks')?.hasAttribute('disabled')).toBe(true);
		pick(1);
		find('late-picks')?.click();
		await passes(0);
		expect(classNeedsStudent).toHaveBeenCalledExactlyOnceWith({
			action: 'lateJoin',
			mainId: 'main1',
			side: 50,
			ranked: ['n2', 'n1'],
		});
	});

	it('a latecomer at the questions owes picks only when the class has picked already', async () => {
		const needs = [1, 2].map((n) => ({ needId: `n${n}`, text: `Need ${n}`, sourceCount: 1 }));
		const comeTo = async (questionsPlace: string): Promise<void> => {
			seat(undefined, { sidePickedAt: 1 });
			const game = questionsGameAt(0, { questionRounds: 1, questionsPlace });
			show(game.stepIndex, 0, { ...game, needs, needsState: 'frozen', needsVersion: 1 });
			await passes(SEAT_GRACE_MS);
			await comesAsNew();
		};
		await comeTo('beforeProposal');
		expect(find('late-picks')).not.toBeNull();
		expect(classNeedsStudent).not.toHaveBeenCalled();
		mounted.unmount();
		mounted = mountSmoke(() => m(NeedsStage, { main }));
		await comeTo('beforeNeeds');
		expect(find('late-picks')).toBeNull();
		expect(classNeedsStudent).toHaveBeenCalledOnce();
	});
});
