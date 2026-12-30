// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import m from 'mithril';
import { classNeedId } from '@freedi/shared-types';
import type { ClassNeed, ClassNeedsGame, Statement } from '@freedi/shared-types';

const world = vi.hoisted(() => ({
	docs: {} as Record<string, Record<string, unknown> | undefined>,
	listeners: {} as Record<string, () => void>,
	setDoc: vi.fn<(...args: unknown[]) => Promise<void>>(async () => undefined),
	student: vi.fn(),
}));
vi.mock('@/lib/firebase', () => ({
	db: {},
	doc: (_db: unknown, collection: string, id: string) => `${collection}/${id}`,
	setDoc: world.setDoc,
}));
vi.mock('@/lib/resilientListeners', async (original) => ({
	...(await original<typeof import('@/lib/resilientListeners')>()),
	resilientOnSnapshot: (_kind: string, path: string, onNext: (snap: unknown) => void) => {
		const tell = (): void =>
			onNext({ exists: () => Boolean(world.docs[path]), data: () => world.docs[path] });
		world.listeners[path] = tell;
		tell();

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

import { t } from '@/lib/i18n';
import { gameAt } from '@/lib/needs/__tests__/gameFixture';
import { readDraft } from '@/lib/needs/needDraft';
import { mountSmoke } from '@/views/__tests__/mountSmoke';
import type { Mounted } from '@/views/__tests__/mountSmoke';
import { MyNeed } from '../steps/MyNeed';
import { NeedsPick } from '../steps/NeedsPick';

const main = { statementId: 'main1', statementSettings: {} } as unknown as Statement;
const MY_NEED = 'classRawNeeds/main1--me';
const MY_CHOICE = 'classNeedChoices/main1--me';
const needs: ClassNeed[] = Array.from({ length: 5 }, (_, i) => ({
	needId: classNeedId(i + 1),
	text: `Need ${i + 1}`,
	sourceCount: 1,
}));

let mounted: Mounted;
let game: ClassNeedsGame;
const find = <T extends HTMLElement>(id: string): T | null =>
	mounted.root.querySelector<T>(`[data-testid="${id}"]`);
const settle = async (): Promise<void> => {
	await vi.advanceTimersByTimeAsync(0);
	mounted.redraw();
};
const show = (step: number, part: number, change: Partial<ClassNeedsGame> = {}): void => {
	const base = gameAt(step, part, change);
	const now = Date.now();
	game = { ...base, clock: { ...base.clock, partStartedAt: now, endsAt: now + 90_000 } };
	mounted?.redraw();
};
const arrives = (path: string, data: Record<string, unknown>): void => {
	world.docs[path] = data;
	world.listeners[path]?.();
	mounted.redraw();
};

beforeEach(() => {
	vi.useFakeTimers();
	localStorage.clear();
	world.docs = {};
	world.listeners = {};
	world.setDoc.mockClear().mockResolvedValue(undefined);
	world.student.mockReset().mockResolvedValue({ ok: true, seq: 1 });
});
afterEach(() => {
	mounted.unmount();
	vi.useRealTimers();
});

describe('writing a need', () => {
	const box = (): HTMLTextAreaElement => find<HTMLTextAreaElement>('need-text')!;
	const type = (text: string): void => {
		box().value = text;
		box().dispatchEvent(new Event('input'));
		mounted.redraw();
	};
	const open = (): void => {
		show(4, 2);
		mounted = mountSmoke(() => m(MyNeed, { main, game }));
	};

	it('sends the sentence, says so, and takes a changed one', async () => {
		open();
		expect(find<HTMLButtonElement>('need-send')?.disabled).toBe(true);
		type(' to  rest ');
		expect(readDraft('main1')).toBe(' to  rest ');
		find('need-send')?.click();
		await settle();
		expect(world.student).toHaveBeenCalledWith({
			action: 'sendNeed',
			mainId: 'main1',
			text: ' to  rest ',
			advised: 0,
		});
		expect(find('needs-write-state')?.textContent).toBe(t('needs.write.sent'));
		expect(readDraft('main1')).toBeNull();
		type('to rest a lot');
		expect(find<HTMLButtonElement>('need-send')?.disabled).toBe(false);
	});

	it('shows what was sent before a reload, and what was only typed', () => {
		world.docs[MY_NEED] = { text: 'to rest', sentAt: 1 };
		open();
		expect(box().value).toBe('to rest');
		expect(find('needs-write-state')?.textContent).toBe(t('needs.write.sent'));
		type('to rest more');
		mounted.unmount();
		open();
		expect(box().value).toBe('to rest more');
	});

	it('undoes the last step, and sends the text that came back', async () => {
		world.docs[MY_NEED] = { text: 'to rest', sentAt: 1 };
		open();
		const back = (): HTMLButtonElement => find<HTMLButtonElement>('undo')!;
		expect(back().disabled).toBe(true);
		type('');
		expect(find('needs-write-state')).toBeNull();
		back().click();
		mounted.redraw();
		expect(box().value).toBe('to rest');
		expect(readDraft('main1')).toBe('to rest');
		expect(find('needs-write-state')?.textContent).toBe(t('needs.write.sent'));
		expect(back().disabled).toBe(true);
	});

	it('keeps refused words on the screen, says why, and lets the student change them', async () => {
		world.student.mockResolvedValue({ ok: false, reason: 'language', words: ['bad'] });
		open();
		type('bad words');
		find('need-send')?.click();
		await settle();
		expect(find('refused-text')?.textContent).toContain(t('needs.blocked.language'));
		expect(find('refused-text')?.querySelector('mark')?.textContent).toBe('bad');
		expect(box().value).toBe('bad words');
		expect(readDraft('main1')).toBeNull();
		type('other words');
		expect(mounted.root.querySelector('[role="alert"]')).toBeNull();
	});

	it('says that a solution is no need, and puts the suggested need in the box', async () => {
		world.student.mockResolvedValue({
			ok: false,
			reason: 'not-a-need',
			kind: 'solution',
			suggestion: 'enough for all',
		});
		open();
		type('buy balls');
		find('need-send')?.click();
		await settle();
		expect(find('need-advice')?.textContent).toContain(t('needs.advice.solution_title'));
		find('need-take')?.click();
		mounted.redraw();
		expect(box().value).toBe('enough for all');
		expect(find('need-advice')).toBeNull();
		find('need-send')?.click();
		await settle();
		expect(world.student).toHaveBeenLastCalledWith(expect.objectContaining({ advised: 1 }));
	});

	it('sends again by itself while the network is gone', async () => {
		world.student.mockRejectedValueOnce(new Error('offline'));
		open();
		type('to rest');
		find('need-send')?.click();
		await settle();
		expect(find('needs-write-state')?.textContent).toBe(t('needs.write.retrying'));
		await vi.advanceTimersByTimeAsync(3_000);
		await settle();
		expect(world.student).toHaveBeenCalledTimes(2);
		expect(find('needs-write-state')?.textContent).toBe(t('needs.write.sent'));
	});

	it('does not ask again and again when the server says no', async () => {
		world.student.mockRejectedValue(
			Object.assign(new Error('no'), { code: 'functions/permission-denied' }),
		);
		open();
		type('to rest');
		find('need-send')?.click();
		await settle();
		await vi.advanceTimersByTimeAsync(10_000);
		mounted.redraw();
		expect(world.student).toHaveBeenCalledOnce();
		expect(mounted.root.textContent).toContain(t('needs.write.failed'));
		expect(find<HTMLButtonElement>('need-send')?.disabled).toBe(false);
	});

	it('takes the draft of another student off the phone', () => {
		localStorage.setItem(
			'joinClass.needDraft',
			JSON.stringify({ owner: 'main1--x', text: 'mine' }),
		);
		open();
		expect(box().value).toBe('');
		expect(localStorage.getItem('joinClass.needDraft')).toBeNull();
	});

	it('is locked when the time is over, and the next step sends what was typed', async () => {
		open();
		type('half a sentence');
		game = { ...game, clock: { ...game.clock, endsAt: Date.now() } };
		mounted.redraw();
		expect(box().readOnly).toBe(true);
		expect(world.student).not.toHaveBeenCalled();
		mounted.unmount();
		show(5, 0);
		mounted = mountSmoke(() => m(NeedsPick, { main, game }));
		await settle();
		expect(world.student).toHaveBeenCalledWith({
			action: 'sendNeed',
			mainId: 'main1',
			text: 'half a sentence',
			advised: 0,
		});
		expect(readDraft('main1')).toBeNull();
	});
});

describe('picking three needs', () => {
	const rows = (): HTMLElement[] => [
		...mounted.root.querySelectorAll<HTMLElement>('[data-testid="need-row"]'),
	];
	const names = (): (string | null | undefined)[] =>
		rows().map((row) => row.querySelector('.needs-pick__text')?.textContent);
	const tap = (text: string): void => {
		rows()
			.find((row) => row.textContent?.includes(text))
			?.click();
		mounted.redraw();
	};
	const open = (change: Partial<ClassNeedsGame> = {}): void => {
		show(5, 2, { needs, needsState: 'open', needsVersion: 2, ...change });
		mounted = mountSmoke(() => m(NeedsPick, { main, game }));
	};

	it('waits for the needs, and says so in other words when the mix failed', () => {
		show(5, 0);
		mounted = mountSmoke(() => m(NeedsPick, { main, game }));
		expect(find('needs-preparing')?.textContent).toBe(t('needs.preparing.title'));
		show(5, 0, { mix: { status: 'failed', rawCount: 3, attempt: 2 } });
		expect(find('needs-preparing')?.textContent).toBe(t('needs.preparing.teacher'));
	});

	it('raises the picks in order, saves them, and lets the student change', async () => {
		world.docs[MY_NEED] = { text: 'x', needsVersion: 2, classNeedId: 'n5' };
		open();
		expect(rows()[4].textContent).toContain(t('needs.pick.mine'));
		tap('Need 4');
		const second = rows().find((row) => row.textContent?.includes('Need 2'));
		second?.focus();
		tap('Need 2');
		expect(document.activeElement).toBe(second);
		expect(names().slice(0, 3)).toEqual(['Need 4', 'Need 2', 'Need 1']);
		expect(mounted.root.textContent).toContain(t('needs.pick.left', { n: 1 }));
		expect(find<HTMLButtonElement>('pick-confirm')?.disabled).toBe(true);
		tap('Need 5');
		tap('Need 1');
		expect(names().slice(0, 3)).toEqual(['Need 4', 'Need 2', 'Need 1']);
		// On a keyboard the arrows of the handle move a pick.
		mounted.root
			.querySelectorAll('[data-testid="need-grip"]')[1]
			.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));
		mounted.redraw();
		find('pick-confirm')?.click();
		await settle();
		expect(world.setDoc).toHaveBeenLastCalledWith(
			MY_CHOICE,
			expect.objectContaining({ ranked: ['n2', 'n4', 'n1'], needsVersion: 2, uid: 'me' }),
			{ merge: true },
		);
		expect(find('needs-pick-state')?.textContent).toBe(t('needs.pick.done'));
	});

	it('orders the picks by dragging one by its handle', async () => {
		world.docs[MY_CHOICE] = { ranked: ['n1', 'n2', 'n3'], needsVersion: 2 };
		open();
		const grips = mounted.root.querySelectorAll<HTMLElement>('[data-testid="need-grip"]');
		expect(grips).toHaveLength(3);
		const ROW = 50;
		mounted.root.querySelectorAll('.needs-pick__row').forEach((row, i) => {
			row.getBoundingClientRect = () => ({ top: i * ROW, height: ROW - 8 }) as DOMRect;
		});
		const pointer = (name: string, y: number): void => {
			const event = new MouseEvent(name, { clientY: y, bubbles: true });
			grips[2].dispatchEvent(Object.assign(event, { pointerId: 1 }));
			mounted.redraw();
		};
		grips[2].setPointerCapture = () => undefined;
		pointer('pointerdown', 120);
		pointer('pointermove', 10);
		expect(names()[0]).toBe('Need 1');
		pointer('pointercancel', 10);
		expect(names()[0]).toBe('Need 1');
		pointer('pointerdown', 120);
		pointer('pointermove', 10);
		pointer('pointerup', 10);
		expect(names().slice(0, 3)).toEqual(['Need 3', 'Need 1', 'Need 2']);
		await vi.advanceTimersByTimeAsync(500);
		expect(world.setDoc).toHaveBeenLastCalledWith(
			MY_CHOICE,
			expect.objectContaining({ ranked: ['n3', 'n1', 'n2'] }),
			{ merge: true },
		);
	});

	it('shows the saved picks after a reload, but not those of an older mix', () => {
		world.docs[MY_CHOICE] = { ranked: ['n3', 'n1', 'n2'], needsVersion: 2 };
		open();
		expect(names()[0]).toBe('Need 3');
		expect(find('needs-pick-state')).not.toBeNull();
		show(5, 2, { needs, needsState: 'open', needsVersion: 3 });
		expect(names()[0]).toBe('Need 1');
	});

	it('changes nothing once the needs are closed', () => {
		open({ needsState: 'frozen' });
		tap('Need 4');
		expect(names()[0]).toBe('Need 1');
		arrives(MY_CHOICE, { ranked: ['n4'], needsVersion: 2 });
		expect(names()[0]).toBe('Need 4');
	});
});
