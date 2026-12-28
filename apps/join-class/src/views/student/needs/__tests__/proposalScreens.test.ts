// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import m from 'mithril';
import { NEEDS_PEN_IDLE_MS, classNeedId, textBody } from '@freedi/shared-types';
import type { ClassNeed, ClassNeedsGame, ClassTable, Statement } from '@freedi/shared-types';

const listened = vi.hoisted((): string[] => []);
const world = vi.hoisted(() => ({
	docs: {} as Record<string, Record<string, unknown> | undefined>,
	listeners: {} as Record<string, () => void>,
	updateDoc: vi.fn<(...args: unknown[]) => Promise<void>>(async () => undefined),
	student: vi.fn(),
}));
vi.mock('@/lib/firebase', () => ({
	db: {},
	doc: (_db: unknown, collection: string, id: string) => `${collection}/${id}`,
	updateDoc: world.updateDoc,
	deleteField: () => 'DELETED',
}));
vi.mock('@/lib/resilientListeners', async (original) => ({
	...(await original<typeof import('@/lib/resilientListeners')>()),
	resilientOnSnapshot: (_kind: string, path: string, onNext: (snap: unknown) => void) => {
		listened.push(path);
		world.listeners[path] = () =>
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
import { compareGameAt } from '@/lib/needs/__tests__/gameFixture';
import { CHECK_WAIT_MS } from '@/lib/needs/checkWait';
import { needsStore } from '@/lib/needs/gameListeners';
import { mountSmoke } from '@/views/__tests__/mountSmoke';
import type { Mounted } from '@/views/__tests__/mountSmoke';
import { ASK_AGAIN_MS, Compare } from '../steps/Compare';
import { OurProposal } from '../steps/OurProposal';
import { Results } from '../steps/Results';

const TABLE = 'main1--1';
const PROPOSAL = `classGroupProposals/${TABLE}`;
const SET = 'classComparisons/main1--me';
const main = { statementId: 'main1', statementSettings: {} } as unknown as Statement;
const needs: ClassNeed[] = [1, 2, 3, 4].map((n) => ({
	needId: classNeedId(n),
	text: `Need ${n}`,
	sourceCount: 1,
}));
const GAME = {
	needs,
	needsVersion: 1,
	groups: [
		{ tableId: TABLE, n: 1, nameIndex: 0, size: 2 },
		{ tableId: 'main1--2', n: 2, nameIndex: 1, size: 3 },
	],
};
const [PROPOSAL_STEP, COMPARE_STEP, RESULTS_STEP] = [6, 7, 8];

let mounted: Mounted;
let game: ClassNeedsGame;
const find = <T extends HTMLElement>(id: string): T | null =>
	mounted.root.querySelector<T>(`[data-testid="${id}"]`);
const all = (id: string): HTMLElement[] => [
	...mounted.root.querySelectorAll<HTMLElement>(`[data-testid="${id}"]`),
];
const pass = async (ms = 0): Promise<void> => {
	await vi.advanceTimersByTimeAsync(ms);
	mounted.redraw();
};
function show(step: number, part: number, change: Partial<ClassNeedsGame> = {}, leftMs = 90_000) {
	const base = compareGameAt(step, part, { ...GAME, ...change });
	const now = Date.now();
	game = { ...base, clock: { ...base.clock, partStartedAt: now, endsAt: now + leftMs } };
	needsStore.game = game;
	mounted?.redraw();
}
const arrives = (path: string, data?: Record<string, unknown>): void => {
	world.docs[path] = data;
	world.listeners[path]?.();
	mounted.redraw();
};
const holds = (writerUid?: string, writerFromMs?: number): void => {
	classState.table = {
		tableId: TABLE,
		mainId: 'main1',
		n: 1,
		nameIndex: 0,
		memberUids: ['me', 'dana'],
		writerUid,
		writerFromMs,
	} as unknown as ClassTable;
	mounted?.redraw();
};
const type = (text: string): void => {
	const box = find<HTMLTextAreaElement>('ours-text')!;
	box.value = text;
	box.dispatchEvent(new Event('input'));
	mounted.redraw();
};
const click = async (id: string): Promise<void> => {
	find(id)!.click();
	await pass();
};

beforeEach(() => {
	vi.useFakeTimers();
	world.docs = {};
	world.listeners = {};
	listened.length = 0;
	world.updateDoc.mockReset().mockResolvedValue(undefined);
	world.student.mockReset().mockResolvedValue({ ok: true, seq: 1 });
	classState.mySubscription = { tableId: TABLE } as typeof classState.mySubscription;
});
afterEach(() => {
	mounted?.unmount();
	needsStore.game = null;
	classState.table = null;
	classState.mySubscription = null;
	vi.useRealTimers();
});

describe('the group’s proposal', () => {
	const open = (leftMs?: number): void => {
		show(PROPOSAL_STEP, 1, {}, leftMs);
		holds();
		mounted = mountSmoke(() => m(OurProposal, { main, game }));
	};
	const mine = (draft?: string): void => {
		holds('me');
		arrives(PROPOSAL, {
			draftBy: 'me',
			draftAt: Date.now(),
			...(draft ? { draft: textBody(draft) } : {}),
		});
	};

	it('loads, then asks who writes first, and takes the pen', async () => {
		open();
		expect(find('ours-live')!.textContent).toBe(t('needs.ours.loading'));
		expect(find('pen-take')).toBeNull();
		arrives(PROPOSAL);
		expect(find('ours-pen')!.textContent).toBe(t('needs.ours.who_first'));
		await click('pen-take');
		expect(world.student).toHaveBeenCalledWith({
			action: 'claimPen',
			mainId: 'main1',
			tableId: TABLE,
		});
		mine();
		expect(document.activeElement).toBe(find('ours-text'));
	});

	it('shows the others the live text and who has the pen, until they stop', async () => {
		open();
		holds('dana');
		arrives(PROPOSAL, { draftBy: 'dana', draftAt: Date.now(), draft: textBody('Take turns') });
		expect(find('ours-live')!.textContent).toBe('Take turns');
		expect(find('ours-pen')!.textContent).toBe(t('needs.ours.pen_with', { name: 'Dana' }));
		for (const id of ['pen-take', 'ours-send', 'ours-text']) {
			expect(find(id)).toBeNull();
		}
		await pass(NEEDS_PEN_IDLE_MS);
		expect(find('pen-take')).not.toBeNull();
	});

	const passes = (): number =>
		world.student.mock.calls.filter(([req]) => req.action === 'passPen').length;

	it('counts down the writer’s time, then saves the last words and passes the pen', async () => {
		open(480_000);
		holds('me', 0);
		arrives(PROPOSAL, { draftBy: 'me', draftAt: Date.now() });
		expect(find('pen-time')!.textContent).toBe('1:30');
		expect(find('ours-pen')!.textContent).toBe(t('needs.ours.pen_yours'));
		await pass(89_000);
		expect(find('pen-time')!.textContent).toBe('0:01');
		type('Take turns');
		await pass(1_250);
		expect(find('ours-text')).toBeNull();
		expect(world.updateDoc).toHaveBeenLastCalledWith(
			PROPOSAL,
			expect.objectContaining({ draft: textBody('Take turns') }),
		);
		expect(passes()).toBe(1);

		holds('dana', 90_000);
		arrives(PROPOSAL, {
			draftBy: 'dana',
			draftAt: Date.now(),
			draft: textBody('Take turns'),
		});
		expect(find('ours-live')!.textContent).toBe('Take turns');
		expect(find('ours-pen')!.textContent).toBe(t('needs.ours.pen_with', { name: 'Dana' }));
		expect(find('pen-time')!.textContent).toBe('1:30');
		await pass(10_000);
		expect(passes()).toBe(1);
	});

	it('passes the pen for a writer whose phone does not', async () => {
		open(480_000);
		holds('dana', 0);
		arrives(PROPOSAL, { draftBy: 'dana', draftAt: Date.now() });
		await pass(91_000);
		expect(passes()).toBe(0);
		await pass(2_000);
		expect(passes()).toBe(1);
	});

	it('says that someone else was faster', async () => {
		open();
		arrives(PROPOSAL);
		world.student.mockResolvedValue({ ok: false, reason: 'pen-taken' });
		await click('pen-take');
		expect(mounted.root.querySelector('[role=alert]')!.textContent).toBe(t('needs.ours.pen_taken'));
	});

	it('saves after a pause, and every three seconds for someone who never pauses', async () => {
		open();
		mine();
		type('Take');
		await pass(1_000);
		expect(world.updateDoc).toHaveBeenCalledTimes(1);
		expect(world.updateDoc.mock.calls[0]).toEqual([
			PROPOSAL,
			{ draft: textBody('Take'), draftAt: expect.any(Number), draftBy: 'me', history: [''] },
		]);
		for (let i = 0; i < 8; i++) {
			type(`Take turns ${i}`);
			await pass(500);
		}
		expect(world.updateDoc).toHaveBeenCalledTimes(2);
	});

	it('saves at once in the last two seconds', async () => {
		open(5_000);
		mine();
		await pass(3_200);
		type('Last words');
		await pass();
		expect(world.updateDoc).toHaveBeenCalledTimes(1);
	});

	it('does not save once the class moved on', async () => {
		open();
		mine();
		type('Take turns');
		show(COMPARE_STEP, 0);
		await pass(2_000);
		expect(world.updateDoc).not.toHaveBeenCalled();
	});

	it('counts the words and keeps a long text from being sent', () => {
		open();
		mine();
		type(Array.from({ length: 46 }, () => 'word').join(' '));
		expect(find<HTMLButtonElement>('ours-send')!.disabled).toBe(true);
		expect(mounted.root.textContent).toContain(t('needs.ours.too_long', { max: 45 }));
		expect(find<HTMLButtonElement>('ours-check')!.disabled).toBe(true);
	});

	it('checks the text and shows what it answers, until the text changes', async () => {
		open();
		mine('Take turns');
		await click('ours-check');
		expect(world.student).toHaveBeenCalledWith({
			action: 'check',
			mainId: 'main1',
			tableId: TABLE,
			body: textBody('Take turns'),
		});
		arrives(PROPOSAL, {
			...world.docs[PROPOSAL],
			check: { body: textBody('Take turns'), coverage: { n1: 1, n3: 1 }, needsVersion: 1 },
		});
		const said = (): string => find('ours-coverage')!.textContent!;
		expect(said()).toContain(t('needs.ours.answers', { n: 2, total: 4 }));
		expect(find('ours-match')!.textContent).toBe(t('needs.ours.match', { p: 50 }));
		const marks = (): boolean[] =>
			all('priority-need').map((row) => row.classList.contains('needs-priority__row--yes'));
		expect(marks()).toEqual([true, false, true, false]);
		type('Take turns.');
		expect(said()).not.toContain(t('needs.ours.stale'));
		type('Take turns by the clock');
		expect(said()).toContain(t('needs.ours.stale'));
		expect(find('ours-match')).toBeNull();
		expect(marks()).toEqual([false, false, false, false]);
	});

	it('is checked by anyone in the group, whoever holds the pen', async () => {
		open();
		arrives(PROPOSAL);
		expect(find<HTMLButtonElement>('ours-check')!.disabled).toBe(true);
		for (const holder of [undefined, 'dana']) {
			world.student.mockClear();
			holds(holder);
			arrives(PROPOSAL, { draftBy: 'dana', draftAt: Date.now(), draft: textBody('Take turns') });
			await click('ours-check');
			expect(world.student).toHaveBeenCalledWith(
				expect.objectContaining({ action: 'check', body: textBody('Take turns') }),
			);
		}
	});

	it('weighs the match by what matters to the class, and lists the needs in that order', () => {
		open();
		show(PROPOSAL_STEP, 1, {
			needs: needs.map((need, i) => ({ ...need, points: [1, 6, 0, 3][i] })),
		});
		arrives(PROPOSAL, {
			draft: textBody('Take turns'),
			check: { body: textBody('Take turns'), coverage: { n2: 1 }, needsVersion: 1 },
		});
		expect(find('ours-match')!.textContent).toBe(t('needs.ours.match', { p: 60 }));
		expect(
			all('priority-need').map((row) => row.querySelector('.needs-priority__text')!.textContent),
		).toEqual(['Need 2', 'Need 4', 'Need 1', 'Need 3']);
	});

	const alerts = (): string =>
		[...mounted.root.querySelectorAll('[role=alert]')].map((one) => one.textContent).join();
	const checkButton = (): HTMLButtonElement => find<HTMLButtonElement>('ours-check')!;
	const hangs = (): ((answer: unknown) => void) => {
		let answer: (value: unknown) => void = () => undefined;
		world.student.mockImplementationOnce(
			() =>
				new Promise((resolve) => {
					answer = resolve;
				}),
		);

		return (value) => answer(value);
	};
	const answered = (text: string, checkedAt = Date.now()): void =>
		arrives(PROPOSAL, {
			...world.docs[PROPOSAL],
			check: { body: textBody(text), coverage: { n1: 1 }, needsVersion: 1, checkedAt },
		});

	it('stops waiting for a check after a limit, and works again', async () => {
		open(480_000);
		mine('Take turns');
		const answer = hangs();
		await click('ours-check');
		await pass(CHECK_WAIT_MS - 1);
		expect(checkButton().disabled).toBe(true);
		await pass(1);
		expect(checkButton().disabled).toBe(false);
		expect(checkButton().textContent).toBe(t('needs.ours.check'));
		expect(alerts()).toBe(t('needs.ours.check_no_answer'));
		await click('ours-check');
		expect(alerts()).toBe('');
		answer({ ok: false, reason: 'check-failed' });
		await pass();
		expect(alerts()).toBe('');
	});

	it('says nothing about a late refusal of a check it gave up on', async () => {
		open(480_000);
		mine('Take turns');
		const first = hangs();
		await click('ours-check');
		await pass(CHECK_WAIT_MS);
		const second = hangs();
		await click('ours-check');
		first({ ok: false, reason: 'check-failed' });
		await pass();
		expect(alerts()).toBe('');
		expect(checkButton().disabled).toBe(true);
		second({ ok: true, seq: 1 });
		await pass();
		expect(checkButton().disabled).toBe(false);
	});

	it('shows an answer that came on the live doc while the call still waits', async () => {
		open(480_000);
		mine('Take turns');
		answered('Take turns', 1);
		hangs();
		await click('ours-check');
		expect(find('ours-coverage')).toBeNull();
		answered('Take turns', 2);
		expect(find('ours-coverage')).not.toBeNull();
		expect(checkButton().disabled).toBe(false);
		await pass(CHECK_WAIT_MS);
		expect(alerts()).toBe('');
	});

	it('takes the line away when the answer comes after all', async () => {
		open(480_000);
		mine('Take turns');
		hangs();
		await click('ours-check');
		await pass(CHECK_WAIT_MS);
		answered('Take turns');
		expect(alerts()).toBe('');
	});

	it('lets the pen be passed while a check waits', async () => {
		open(480_000);
		mine('Take turns');
		hangs();
		await click('ours-check');
		expect(find<HTMLButtonElement>('pen-give')!.disabled).toBe(false);
		await click('pen-give');
		expect(world.student).toHaveBeenLastCalledWith(
			expect.objectContaining({ action: 'releasePen' }),
		);
	});

	it('says at once that there is no connection', async () => {
		open();
		mine('Take turns');
		const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
		await click('ours-check');
		expect(world.student).not.toHaveBeenCalled();
		expect(alerts()).toContain(t('needs.net.offline'));
		expect(checkButton().disabled).toBe(false);
		online.mockRestore();
		mounted.redraw();
		expect(alerts()).toBe('');
	});

	it('says so also about a text that was checked before', async () => {
		open();
		mine('Take turns');
		answered('Take turns');
		const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
		await click('ours-check');
		mounted.redraw();
		expect(alerts()).toContain(t('needs.net.offline'));
		online.mockRestore();
	});

	it('goes on without a check when none came', async () => {
		open();
		mine('Take turns');
		world.student.mockResolvedValue({ ok: false, reason: 'check-failed' });
		await click('ours-check');
		expect(mounted.root.querySelector('[role=alert]')!.textContent).toBe(
			t('needs.ours.check_failed'),
		);
		expect(find<HTMLButtonElement>('ours-send')!.disabled).toBe(false);
	});

	it('sends, says so, and opens again when the text is improved', async () => {
		open();
		mine('Take turns');
		await click('ours-send');
		expect(find('ours-state')!.textContent).toBe(t('needs.ours.sent_more'));
		type('Take turns by the clock');
		expect(find('ours-send')).not.toBeNull();
	});

	it('keeps sending while the network is gone', async () => {
		open();
		mine('Take turns');
		world.student.mockRejectedValueOnce(new Error('offline'));
		await click('ours-send');
		expect(find('ours-state')!.textContent).toBe(t('needs.ours.retrying'));
		await pass(3_000);
		expect(find('ours-state')!.textContent).toBe(t('needs.ours.sent_more'));
	});

	it('passes the pen on with everything that was typed', async () => {
		open();
		mine();
		type('Half a plan');
		await click('pen-give');
		expect(world.updateDoc).toHaveBeenCalledTimes(1);
		expect(world.student).toHaveBeenCalledWith({
			action: 'releasePen',
			mainId: 'main1',
			tableId: TABLE,
		});
	});

	const box = (): string => find<HTMLTextAreaElement>('ours-text')!.value;
	const saved = (): unknown => world.updateDoc.mock.lastCall?.[1];

	it('undoes only what there is, and saves the result for the group', async () => {
		open(480_000);
		mine('Take turns');
		expect(find<HTMLButtonElement>('undo')!.disabled).toBe(true);
		type('');
		await click('undo');
		expect(box()).toBe('Take turns');
		expect(saved()).toMatchObject({ draft: textBody('Take turns'), history: [] });
		expect(find<HTMLButtonElement>('undo')!.disabled).toBe(true);
	});

	it('brings back what the holder before deleted, also after a reload', async () => {
		open(480_000);
		holds('me');
		arrives(PROPOSAL, {
			draftBy: 'me',
			draftAt: Date.now(),
			draft: textBody(''),
			history: ['', 'Half a plan'],
		});
		await click('undo');
		expect(box()).toBe('Half a plan');
	});

	it('has no undo for the ones who read', () => {
		open();
		holds('dana');
		arrives(PROPOSAL, { draftBy: 'dana', draftAt: Date.now(), history: ['Half a plan'] });
		expect(find('undo')).toBeNull();
	});

	it('says sent, checked and stale of the text after an undo', async () => {
		open(480_000);
		mine('Take turns');
		arrives(PROPOSAL, {
			...world.docs[PROPOSAL],
			sent: { body: textBody('Take turns'), hash: 'h1' },
			check: { body: textBody('Take turns'), coverage: { n1: 1 }, needsVersion: 1 },
		});
		type('Take turns by the clock');
		expect(find('ours-send')).not.toBeNull();
		await click('undo');
		expect(find('ours-state')!.textContent).toBe(t('needs.ours.sent_more'));
		expect(find('ours-answers')).not.toBeNull();
	});

	it('never shows a refused text as sent after an undo', async () => {
		open(480_000);
		mine('Take turns');
		type('Bad words here');
		world.student.mockResolvedValue({ ok: false, reason: 'language' });
		await click('ours-send');
		type('');
		await click('undo');
		expect(box()).toBe('Bad words here');
		expect(find('ours-state')).toBeNull();
		expect(find('ours-send')).not.toBeNull();
	});

	it('forgets what it sent once the pen was elsewhere', async () => {
		open(480_000);
		mine('Plan one');
		await click('ours-send');
		holds('dana');
		holds('me');
		arrives(PROPOSAL, {
			draftBy: 'me',
			draftAt: Date.now(),
			draft: textBody('Plan two'),
			history: ['Plan one'],
			sent: { body: textBody('Plan two') },
		});
		await click('undo');
		expect(box()).toBe('Plan one');
		expect(find('ours-send')).not.toBeNull();
	});

	it('is read only when the time is over', async () => {
		open(1_000);
		mine('Take turns');
		await pass(1_300);
		expect(find('ours-text')).toBeNull();
		expect(find('ours-state')!.textContent).toBe(t('needs.clock.over'));
	});
});

describe('comparing', () => {
	const dealt = ['x', 'y', 'z'].map((key) => ({ key, body: textBody(`Plan ${key}`) }));
	const set = {
		mainId: 'main1',
		uid: 'me',
		rows: ['n1', 'n2', 'n4'],
		dealt,
		needsVersion: 1,
	};
	const open = (part = 1, change: Partial<ClassNeedsGame> = {}): void => {
		show(COMPARE_STEP, part, change);
		mounted = mountSmoke(() => m(Compare, { main, game }));
	};
	const saved = (): unknown => world.updateDoc.mock.lastCall?.[1];

	it('asks again for its set when the class places and none came, a few times only', async () => {
		show(COMPARE_STEP, 1);
		mounted = mountSmoke(() => m(Compare, { main, game }));
		const listens = (): number => listened.filter((path) => path === SET).length;
		expect(listens()).toBe(1);
		await pass(ASK_AGAIN_MS[0]);
		expect(listens()).toBe(2);
		await pass(ASK_AGAIN_MS[1]);
		await pass(ASK_AGAIN_MS[2]);
		await pass(120_000);
		expect(listens()).toBe(1 + ASK_AGAIN_MS.length);
	});

	it('does not ask again while the server still hands out, or once the set is here', async () => {
		show(COMPARE_STEP, 0);
		mounted = mountSmoke(() => m(Compare, { main, game }));
		await pass(60_000);
		expect(listened.filter((path) => path === SET)).toHaveLength(1);
		show(COMPARE_STEP, 1);
		arrives(SET, set);
		await pass(60_000);
		expect(listened.filter((path) => path === SET)).toHaveLength(1);
		expect(find('compare-wait')).toBeNull();
	});

	it('waits for the deal, and says when there is nothing to compare', () => {
		open(0);
		arrives(SET, set);
		expect(find('compare-wait')!.textContent).toBe(t('needs.compare.dealing'));
		show(COMPARE_STEP, 0, { work: { key: 'k', status: 'failed', startedAt: 1 } } as never);
		expect(find('compare-wait')!.textContent).toBe(t('needs.compare.too_few'));
	});

	it('shows three proposals and the student’s needs, and names no group', () => {
		open();
		arrives(SET, set);
		expect(all('offer').map((one) => one.textContent)).toEqual(['Plan x', 'Plan y', 'Plan z']);
		expect(all('need-slot').map((one) => one.dataset.need)).toEqual(['n1', 'n2', 'n4']);
	});

	it('places by a tap on a proposal and then on needs, and saves', async () => {
		open();
		arrives(SET, set);
		all('need-slot')[0].click();
		await pass(500);
		expect(world.updateDoc).not.toHaveBeenCalled();
		all('offer')[1].click();
		mounted.redraw();
		expect(all('offer')[1].getAttribute('aria-pressed')).toBe('true');
		all('need-slot')[0].click();
		all('need-slot')[2].click();
		await pass(500);
		expect(saved()).toEqual({ placements: { n1: 'y', n4: 'y' }, doneAt: 'DELETED' });
		expect(find('compare-state')!.textContent).toBe(t('needs.compare.left', { n: 1 }));
		all('need-slot')[1].click();
		await pass(500);
		expect(saved()).toEqual({
			placements: { n1: 'y', n2: 'y', n4: 'y' },
			doneAt: expect.any(Number),
		});
		expect(find('compare-state')!.textContent).toBe(t('needs.compare.done_open'));
	});

	it('places by dragging the letter, and a press without a move only holds it', async () => {
		open();
		arrives(SET, set);
		const grip = all('offer-grip')[2];
		grip.setPointerCapture = () => undefined;
		const pointer = (name: string, x: number, y: number): void => {
			const event = new MouseEvent(name, { clientX: x, clientY: y, bubbles: true });
			grip.dispatchEvent(Object.assign(event, { pointerId: 1 }));
		};
		pointer('pointerdown', 10, 10);
		pointer('pointerup', 11, 11);
		mounted.redraw();
		expect(all('offer')[2].getAttribute('aria-pressed')).toBe('true');

		Element.prototype.scrollBy = () => undefined;
		document.elementFromPoint = () => all('need-slot')[1];
		pointer('pointerdown', 10, 10);
		pointer('pointermove', 60, 200);
		expect(document.querySelector('.needs-ghost')).not.toBeNull();
		pointer('pointerup', 60, 200);
		expect(document.querySelector('.needs-ghost')).toBeNull();
		await pass(500);
		expect(saved()).toMatchObject({ placements: { n2: 'z' } });
	});

	it('opens a need again when its proposal was hidden', async () => {
		open();
		arrives(SET, { ...set, placements: { n1: 'x', n2: 'x', n4: 'y' } });
		expect(find('compare-state')!.textContent).toBe(t('needs.compare.done_open'));
		all('offer')[1].click();
		all('need-slot')[0].click();
		await pass(500);
		arrives(SET, { ...set, dealt: [{ key: 'w', body: textBody('Plan w') }, ...dealt.slice(1)] });
		expect(find('compare-state')!.textContent).toBe(t('needs.compare.left', { n: 1 }));
	});

	it('does not show a set that was dealt for other needs', () => {
		open();
		arrives(SET, { ...set, needsVersion: 0 });
		expect(all('offer')).toHaveLength(0);
	});
});

describe('the results', () => {
	const results = {
		basis: 'comparison',
		order: [
			{ tableId: 'main1--2', place: 1, score: 0.6, cover: 0.5 },
			{ tableId: TABLE, place: 2, score: 0.4, cover: 0.5 },
		],
		winnerIds: ['main1--2'],
		champions: { n2: [TABLE] },
		goal: { share: 0.8, best: 0.5, reached: false },
		talkNeedId: 'n4',
		computedAt: 1,
		needsVersion: 1,
	};
	const open = (change: Partial<ClassNeedsGame>): void => {
		show(RESULTS_STEP, 1, change);
		mounted = mountSmoke(() => m(Results, { main, game }));
	};

	it('waits until they are counted', () => {
		open({});
		expect(find('results-wait')!.textContent).toBe(t('needs.results.computing'));
	});

	it('tell a group its place and the needs it won, and what the class talks about', () => {
		open({ results });
		expect(find('result-place')!.textContent).toContain(
			t('needs.results.place', { n: 2, total: 2 }),
		);
		expect(find('result-champion')!.textContent).toContain('Need 2');
		expect(find('result-class')!.textContent).toContain('Need 4');
	});

	it('tell the winners why they won, and no other group', () => {
		const winners = [{ tableId: TABLE, body: textBody('Ours'), answered: ['n1', 'n3'] }];
		open({ results: { ...results, winnerIds: [TABLE], winners } });
		expect(find('winner-reason')!.textContent).toContain(
			t('needs.results.yours_answers', { n: 2, total: 4 }),
		);
		expect(find('needs-unanswered')!.textContent).toContain('Need 2');
		open({ results });
		expect(find('winner-reason')).toBeNull();
	});

	it('tell the winners that they won', () => {
		open({ results: { ...results, winnerIds: [TABLE] } });
		expect(find('result-place')!.textContent).toContain(t('needs.results.won'));
	});

	it('say who sits in my group beside its name', () => {
		holds();
		open({ results });
		expect(find('result-members')!.textContent).toContain('Dana');
	});

	it('are the class’s alone for a student with no group', () => {
		classState.mySubscription = null;
		open({ results });
		expect(find('result-place')).toBeNull();
		expect(find('result-class')).not.toBeNull();
	});

	it('have no winner and no places when nobody compared', () => {
		open({ results: { ...results, basis: 'none', winnerIds: [], champions: {} } });
		expect(find('result-place')).toBeNull();
		expect(find('result-class')!.textContent).toContain(t('needs.results.no_winner'));
	});
});
