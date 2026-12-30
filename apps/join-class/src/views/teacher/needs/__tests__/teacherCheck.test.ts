// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import m from 'mithril';
import { returnKey, textBody } from '@freedi/shared-types';
import type { ClassGroupProposal, ClassNeedsGame } from '@freedi/shared-types';

vi.mock('@/lib/firebase', () => ({}));
vi.mock('@/lib/sentry', () => ({ captureException: vi.fn() }));
vi.mock('@/lib/needs/awayMarks', () => ({
	awayMarks: { all: null },
	watchAwayMarks: () => () => undefined,
}));
const api = vi.hoisted(() => ({ classNeedsTeacher: vi.fn(), classNeedsStage: vi.fn() }));
vi.mock('@/lib/needs/api', () => ({ ...api, classNeedsStudent: vi.fn() }));

import { t } from '@/lib/i18n';
import { gameAt } from '@/lib/needs/__tests__/gameFixture';
import { needsStore } from '@/lib/needs/gameListeners';
import { groupProposals } from '@/lib/needs/groupProposals';
import { checkStateOf } from '@/lib/needs/teacherCheck';
import { mountSmoke } from '@/views/__tests__/mountSmoke';
import type { Mounted } from '@/views/__tests__/mountSmoke';
import { moveRefusalReason, pressPrimary } from '../gameActions';
import { NeedsTexts } from '../NeedsTexts';
import { CheckList } from '../CheckList';
import { RateStage } from '../RateStage';
import { statusText } from '../statusLine';

const GAME = {
	groups: [1, 2, 3].map((n) => ({ tableId: `t${n}`, n, nameIndex: n - 1, size: 2 })),
};
const proposal = (
	tableId: string,
	state: string,
	change: Partial<ClassGroupProposal> = {},
): ClassGroupProposal =>
	({
		mainId: 'main1',
		tableId,
		sent: { body: textBody(`Plan ${tableId}`), version: 1, sentAt: 1, sentBy: 'x', hash: tableId },
		entry: { hash: tableId, state, by: 'ai', checkedAt: 2 },
		...change,
	}) as ClassGroupProposal;

let mounted: Mounted;
let game: ClassNeedsGame;
const all = (id: string): HTMLElement[] => [
	...mounted.root.querySelectorAll<HTMLElement>(`[data-testid="${id}"]`),
];
const settle = async (): Promise<void> => {
	await new Promise((resolve) => setTimeout(resolve, 0));
	mounted.redraw();
};
const texts = (): void => {
	mounted = mountSmoke(() => m(NeedsTexts, { game }));
};

beforeEach(() => {
	m.route.prefix = '';
	api.classNeedsTeacher.mockReset().mockResolvedValue({ ok: true, seq: 1, changed: [] });
	api.classNeedsStage.mockReset().mockResolvedValue({ seq: 1, picked: 0, picking: 0 });
	game = gameAt(7, 1, GAME);
	needsStore.game = game;
	groupProposals.all = [proposal('t1', 'ok'), proposal('t2', 'look'), proposal('t3', 'returned')];
});
afterEach(() => {
	mounted?.unmount();
	groupProposals.all = null;
	needsStore.game = null;
});

describe('a text she sent back, sent again', () => {
	const again = proposal('t1', 'ok', { returnedKeys: [returnKey(textBody('PLAN, t1'))] });

	it('shows as returned before, and approve all leaves it', () => {
		groupProposals.all = [again, proposal('t2', 'ok')];
		texts();
		const item = all('check-item').find((one) => one.dataset.state === 'returned');
		expect(item?.textContent).toContain(t('needs.check.state_returned'));
		expect(item?.querySelector('[data-testid="check-approve"]')).not.toBeNull();
		expect(statusText(game, null)).toBe(t('needs.status.to_read', { n: 2, k: 0 }));
		all('check-approve-all')[0].click();
		expect(api.classNeedsTeacher).toHaveBeenCalledWith(
			expect.objectContaining({ items: [{ tableId: 't2', hash: 't2' }] }),
		);
	});

	it('when hidden can be shown again on her page, which approves nothing', () => {
		groupProposals.all = [{ ...again, hiddenAt: 3 }];
		texts();
		expect(all('check-hide')).toHaveLength(1);
		expect(all('check-approve')).toHaveLength(0);
	});

	it('in other words is marked for her to read, not counted as passed', () => {
		const sent = { ...again.sent, hash: 'reworded', body: textBody('Other words') };
		const entry = { hash: 'reworded', state: 'ok', by: 'ai', checkedAt: 4 };
		expect(checkStateOf({ ...again, sent, entry } as never)).toBe('look');
	});
});

describe('while the class waits for the teacher', () => {
	it('shows the proposals on the board without names, and covers what the AI doubts', () => {
		expect(statusText(game, null)).toBe(t('needs.status.to_read', { n: 3, k: 2 }));
		mounted = mountSmoke(() =>
			m(RateStage, { game, onGroup: () => undefined } as unknown as m.Attributes & never),
		);
		const board = (): string => mounted.root.textContent ?? '';
		expect(board()).toContain('Plan t1');
		expect(board()).not.toContain('Plan t2');
		expect(mounted.root.querySelector('.needs-check-list__group')).toBeNull();
		all('check-uncover')[0].click();
		mounted.redraw();
		expect(board()).toContain('Plan t2');
	});

	it('lists what needs her first, each state in words', () => {
		texts();
		expect(all('check-item').map((item) => item.dataset.state)).toEqual([
			'look',
			'notYet',
			'passed',
		]);
		expect(all('check-item')[0].textContent).toContain(t('needs.review.look'));
	});

	it('approves all she sees, and says which text changed meanwhile', async () => {
		api.classNeedsTeacher.mockResolvedValue({ ok: true, seq: 1, approved: 2, changed: ['t1'] });
		texts();
		all('check-approve-all')[0].click();
		await settle();
		expect(api.classNeedsTeacher).toHaveBeenCalledWith({
			action: 'approveProposals',
			mainId: 'main1',
			items: ['t2', 't3', 't1'].map((id) => ({ tableId: id, hash: id })),
		});
		expect(all('check-item')[2].textContent).toContain(t('needs.ours.stale'));
	});

	it('sends a text back with the hash she read', async () => {
		texts();
		all('check-return')[0].click();
		await settle();
		expect(api.classNeedsTeacher).toHaveBeenCalledWith({
			action: 'returnProposal',
			mainId: 'main1',
			tableId: 't2',
			hash: 't2',
		});
	});

	it('keeps the texts and says so when a press fails', async () => {
		api.classNeedsTeacher.mockRejectedValue(new Error('offline'));
		texts();
		all('check-approve')[0].click();
		await settle();
		expect(all('check-item')).toHaveLength(3);
		expect(mounted.root.querySelector('[role="alert"]')).not.toBeNull();
	});

	it('the bar approves what passed; "too few" lasts until enough may enter', async () => {
		api.classNeedsTeacher.mockResolvedValue({ ok: false, reason: 'too-few-proposals' });
		await pressPrimary(game, 'openPart');
		expect(api.classNeedsTeacher).toHaveBeenCalledWith({
			action: 'approveProposals',
			mainId: 'main1',
			passed: true,
		});
		expect(moveRefusalReason(game)).toBe('too-few-proposals');
		const approved = { hash: 't2', at: 3, by: 'teacher' };
		groupProposals.all = [proposal('t1', 'ok'), proposal('t2', 'look', { approved })];
		expect(moveRefusalReason(game)).toBeNull();
	});
});

describe('new versions', () => {
	const show = (part: number): void => {
		game = gameAt(7, part, GAME);
		needsStore.game = game;
		mounted = mountSmoke(() =>
			m('div', [
				m(RateStage, { game, onGroup: () => undefined } as unknown as m.Attributes & never),
				m(CheckList, { game }),
			]),
		);
	};

	it('cannot be let in or sent back once the class rates again; a text can still be hidden', () => {
		show(7);
		for (const id of ['approve-new', 'check-approve', 'check-approve-all', 'check-return']) {
			expect(all(id), id).toHaveLength(0);
		}
		expect(all('check-hide').length).toBeGreaterThan(0);
	});

	it('are offered while the groups improve, in one press', async () => {
		show(4);
		all('approve-new')[0].click();
		expect(mounted.root.textContent).toContain(t('needs.bar.approve_new', { n: 1 }));
		await settle();
		expect(api.classNeedsTeacher).toHaveBeenCalledWith({
			action: 'approveProposals',
			mainId: 'main1',
			passed: true,
		});
	});
});
