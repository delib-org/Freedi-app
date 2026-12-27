// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import m from 'mithril';
import { GROUPS_BY } from '@freedi/shared-types';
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
vi.mock('@/lib/needs/qrEncoder', () => ({
	loadQrEncoder: () => Promise.resolve(),
	qrOf: (url: string) => `<svg data-url="${url}"></svg>`,
}));
vi.mock('../../c2/rosterWatch', () => ({
	watchTableRoster: () => ({
		subs: [{ userId: 'me', user: { displayName: 'Maya' } }],
		ready: true,
		sync: vi.fn(),
		stop: vi.fn(),
	}),
}));
const classNeedsStudent = vi.hoisted(() => vi.fn());
vi.mock('@/lib/needs/api', () => ({ classNeedsStudent, classNeedsTeacher: vi.fn() }));

import { classState } from '@/lib/classroom/classState';
import { t } from '@/lib/i18n';
import { gameAt } from '@/lib/needs/__tests__/gameFixture';
import { needsStore } from '@/lib/needs/gameListeners';
import { NOTICE_MS, sayOfGroups } from '@/lib/needs/groupPress';
import { mountSmoke } from '@/views/__tests__/mountSmoke';
import type { Mounted } from '@/views/__tests__/mountSmoke';
import { NeedsStage } from '../NeedsStage';
import { endLate } from '../lateSeat';
import { prefetchGame } from '../prefetch';
import { typedCode } from '../steps/OpenGroups';

const main = { statementId: 'main1', statementSettings: {} } as unknown as Statement;
const MINE = 'main1--1';
const OTHER = 'main1--2';

describe('the phone where students open the groups', () => {
	let mounted: Mounted;
	const text = (): string => mounted.root.textContent ?? '';
	const find = <T extends HTMLElement = HTMLElement>(id: string): T | null =>
		mounted.root.querySelector<T>(`[data-testid="${id}"]`);
	const show = (step: number, change: Partial<ClassNeedsGame> = {}): void => {
		const now = Date.now();
		const game = gameAt(step, 0, { groups: [], enteredAt: now, ...change });
		needsStore.game = {
			...game,
			plan: { ...game.plan, rules: { ...game.plan.rules, groupsBy: GROUPS_BY.students } },
			clock: { ...game.clock, partStartedAt: now, endsAt: now + game.clock.plannedMs },
		};
		mounted.redraw();
	};
	const group = (size: number, tableId = MINE) => ({ tableId, n: 1, nameIndex: 0, size });
	const seat = (tableId?: string, members = ['me']): void => {
		classState.mySubscription = { userId: 'me', tableId } as StatementSubscription;
		classState.table = tableId
			? ({ tableId, n: 1, nameIndex: 0, memberUids: members, groupCode: '4821' } as ClassTable)
			: null;
	};
	const passes = async (ms: number): Promise<void> => {
		await vi.advanceTimersByTimeAsync(ms);
		mounted.redraw();
	};

	beforeEach(async () => {
		await prefetchGame();
		vi.useFakeTimers();
		window.history.replaceState(null, '', '/m/main1');
		classNeedsStudent.mockReset().mockResolvedValue({ ok: true, seq: 1 });
		classState.mySide = null;
		endLate();
		sayOfGroups(null);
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
		classState.mySubscription = null;
		classState.table = null;
	});

	it('offers to open a group or type a code, and never speaks of sides or tables', async () => {
		seat();
		show(3);
		expect(text()).toContain(t('needs.group.how'));
		find('group-open')?.click();
		await passes(0);
		expect(classNeedsStudent).toHaveBeenCalledExactlyOnceWith({
			action: 'openGroup',
			mainId: 'main1',
		});
		expect(text()).not.toContain(t('needs.group.mixed'));
		expect(text()).not.toContain(t('needs.group.sit'));
	});

	it('sends the four digits, and keeps them when refused', async () => {
		seat();
		show(3);
		const input = find<HTMLInputElement>('group-code-input') as HTMLInputElement;
		expect(find<HTMLButtonElement>('group-join')?.disabled).toBe(true);
		input.value = '48 21';
		input.dispatchEvent(new Event('input'));
		mounted.redraw();
		classNeedsStudent.mockResolvedValueOnce({ ok: false, reason: 'group-full' });
		find('group-join')?.click();
		await passes(0);
		expect(classNeedsStudent).toHaveBeenCalledExactlyOnceWith({
			action: 'joinGroup',
			mainId: 'main1',
			groupCode: '4821',
		});
		expect(find('needs-notice')?.textContent).toBe(t('needs.group.refused_full'));
		expect(find<HTMLInputElement>('group-code-input')?.value).toBe('4821');
		await passes(NOTICE_MS);
		expect(find('needs-notice')).toBeNull();
	});

	it('reads the digits of any keyboard', () => {
		expect(typedCode('٤٨۲1x9')).toBe('4821');
	});

	it('shows the QR, the code and the count, without a table number', () => {
		seat(MINE);
		show(3, { groups: [group(1)] });
		expect(find('group-qr')?.innerHTML).toContain('/m/main1?group=4821');
		expect(find('group-code')?.textContent).toBe('4821');
		expect(find('group-code')?.getAttribute('dir')).toBe('ltr');
		expect(text()).toContain(t('needs.group.alone'));
		expect(text()).not.toContain(t('table.number', { n: 1 }));
		expect(find('group-leave')).not.toBeNull();
	});

	it('says full in place of the code', () => {
		seat(MINE, ['me', 'a', 'b', 'c']);
		show(3, { groups: [group(4)] });
		expect(text()).toContain(t('needs.group.is_full'));
		expect(find('group-qr')).toBeNull();
	});

	it('a scanned code joins once and leaves the address', async () => {
		window.history.replaceState(null, '', '/m/main1?group=4821');
		seat();
		show(3);
		await passes(0);
		mounted.redraw();
		expect(classNeedsStudent).toHaveBeenCalledExactlyOnceWith({
			action: 'joinGroup',
			mainId: 'main1',
			groupCode: '4821',
		});
		expect(window.location.search).toBe('');
	});

	it('a scanned code after the step says that dividing ended', async () => {
		window.history.replaceState(null, '', '/m/main1?group=4821');
		seat(MINE);
		show(4, { groups: [group(2)] });
		expect(find('needs-notice')?.textContent).toBe(t('needs.group.refused_over'));
		expect(classNeedsStudent).not.toHaveBeenCalled();
		expect(window.location.search).toBe('');
	});

	it.each([
		['had no group', undefined],
		['was alone', MINE],
	])('tells a student who %s where the server put them', async (_case, tableId) => {
		seat(tableId);
		show(3, { groups: tableId ? [group(1)] : [] });
		seat(OTHER, ['me', 'a']);
		show(4, { groups: [group(2, OTHER)] });
		await passes(0);
		expect(text()).toContain(t('needs.late.seated'));
		find('late-done')?.click();
		mounted.redraw();
		expect(find('late-done')).toBeNull();
		expect(classNeedsStudent).not.toHaveBeenCalled();
	});

	it('shows no such card to a student whose group stayed', async () => {
		seat(MINE, ['me', 'a']);
		show(3, { groups: [group(2)] });
		show(4, { groups: [group(2)] });
		await passes(0);
		expect(find('late-done')).toBeNull();
	});
});
