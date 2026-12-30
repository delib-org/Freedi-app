// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import m from 'mithril';
import { NEEDS_REFUSAL } from '@freedi/shared-types';
import type {
	ClassNeedsGame,
	ClassNeedsResponse,
	ClassNeedsTeacherRequest,
} from '@freedi/shared-types';

vi.mock('@/lib/firebase', () => ({}));
const setStatementLanguage = vi.hoisted(() => vi.fn(async () => undefined));
vi.mock('@/lib/store', async (original) => ({
	...(await original<typeof import('@/lib/store')>()),
	setStatementLanguage,
}));
vi.mock('@/lib/sentry', () => ({ captureException: vi.fn() }));
const send = vi.hoisted(() =>
	vi.fn<(req: ClassNeedsTeacherRequest) => Promise<ClassNeedsResponse>>(),
);
vi.mock('@/lib/needs/api', () => ({ classNeedsTeacher: send, classNeedsStudent: vi.fn() }));

import { t } from '@/lib/i18n';
import { FIXTURE_NOW, compareGameAt, gameAt } from '@/lib/needs/__tests__/gameFixture';
import { needsStore } from '@/lib/needs/gameListeners';
import { mountSmoke } from '@/views/__tests__/mountSmoke';
import type { Mounted } from '@/views/__tests__/mountSmoke';
import { NavBar } from '../NavBar';
import { closePeek, closePeekOnMove, peekedStep } from '../StepPeek';

const counts = {
	joined: 28,
	ready: 25,
	chosen: 20,
	seated: 0,
	sent: 7,
	picked: null,
	comparing: null,
};

describe('the teacher’s bar', () => {
	let mounted: Mounted;
	let game: ClassNeedsGame;

	const press = async (id: string): Promise<void> => {
		mounted.root.querySelector<HTMLElement>(`[data-testid="${id}"]`)?.click();
		await vi.advanceTimersByTimeAsync(0);
		mounted.redraw();
	};
	const textOf = (id: string): string =>
		mounted.root.querySelector(`[data-testid="${id}"]`)?.textContent ?? '';
	const show = (at: ClassNeedsGame): void => {
		game = at;
		needsStore.game = at;
		mounted = mountSmoke(() =>
			m(NavBar, {
				game,
				status: 'live',
				counts,
				peeked: peekedStep(),
				language: 'he',
				onShowQr: () => undefined,
			}),
		);
	};

	beforeEach(() => {
		vi.useFakeTimers({ now: FIXTURE_NOW, toFake: ['setTimeout', 'setInterval', 'Date'] });
		send.mockReset().mockResolvedValue({ ok: true, seq: 2 });
	});
	afterEach(() => {
		closePeek();
		mounted.unmount();
		vi.useRealTimers();
	});

	it('changes the language of the class in the middle of a game', async () => {
		show(gameAt(4));
		const select = (): HTMLSelectElement =>
			mounted.root.querySelector<HTMLSelectElement>('[data-testid="needs-class-language"]')!;
		if (!select()) {
			mounted.root.querySelector<HTMLElement>('.needs-more .disclosure__toggle')?.click();
			mounted.redraw();
		}
		expect(select().value).toBe('he');
		const pick = async (value: string): Promise<void> => {
			select().value = value;
			select().dispatchEvent(new Event('change'));
			await vi.advanceTimersByTimeAsync(0);
			mounted.redraw();
		};
		await pick('ar');
		expect(setStatementLanguage).toHaveBeenLastCalledWith('main1', 'ar');
		await pick('');
		expect(setStatementLanguage).toHaveBeenLastCalledWith('main1', null);
	});

	it('starts the game with its one big button', async () => {
		show(gameAt(0));
		await press('needs-primary');
		expect(send).toHaveBeenCalledExactlyOnceWith({ action: 'start', mainId: 'main1' });
	});

	it('opens the podium place by place, and only then offers to end the game', async () => {
		const results = {
			basis: 'consensus',
			winnerIds: ['a'],
			goal: { share: 0.3, best: 0.5, reached: true },
			consensus: {
				outcome: 'winner',
				leadingIds: [],
				proposals: ['a', 'b'].map((tableId, i) => ({
					tableId,
					ranked: true,
					score: 0.5 - i * 0.2,
					n: 9,
					N: 9,
					faces: [],
				})),
			},
		} as unknown as ClassNeedsGame['results'];
		show(gameAt(8, 1, { results, podium: { from: 4, at: 0 } }));
		expect(textOf('needs-primary')).toBe(t('needs.bar.reveal'));
		await press('needs-primary');
		expect(send).toHaveBeenCalledExactlyOnceWith({
			action: 'revealPlace',
			mainId: 'main1',
			place: 2,
		});
		// The drums roll for the last place: nothing to press until it is up.
		game = { ...game, podium: { from: 1, at: FIXTURE_NOW } };
		mounted.redraw();
		const button = mounted.root.querySelector<HTMLButtonElement>('[data-testid="needs-primary"]');
		expect(button?.getAttribute('aria-disabled')).toBe('true');
		await press('needs-primary');
		expect(send).toHaveBeenCalledOnce();
		game = { ...game, podium: { from: 1, at: 0 } };
		mounted.redraw();
		expect(textOf('needs-primary')).toBe(t('needs.bar.finish'));
	});

	it('opens the next step for the class it sees, so two presses move one step', async () => {
		show(gameAt(2, 0, { seq: 7 }));
		await press('needs-primary');
		expect(send).toHaveBeenCalledExactlyOnceWith({
			action: 'goTo',
			mainId: 'main1',
			stepIndex: 3,
			expectedSeq: 7,
		});
	});

	it('a circle opens the card and moves nobody; its button moves the class and closes it', async () => {
		show(gameAt(2));
		await press('needs-step-1');
		expect(send).not.toHaveBeenCalled();
		expect(textOf('needs-peek')).toContain(t('needs.peek.back.other'));
		await press('needs-peek-go');
		expect(send).toHaveBeenCalledWith(expect.objectContaining({ action: 'goTo', stepIndex: 1 }));
		expect(peekedStep()).toBeNull();
	});

	it('the class’s own step has nothing to press', async () => {
		show(gameAt(2));
		await press('needs-step-2');
		expect(textOf('needs-peek')).toContain(t('needs.peek.here'));
		expect(mounted.root.querySelector('[data-testid="needs-peek-go"]')).toBeNull();
	});

	it.each([
		[NEEDS_REFUSAL.noGroups, 'needs.refusal.no_groups'],
		[NEEDS_REFUSAL.noClassNeeds, 'needs.refusal.no_class_needs'],
		[NEEDS_REFUSAL.tooFewProposals, 'needs.refusal.too_few_to_rate'],
		[NEEDS_REFUSAL.noComparison, 'needs.refusal.no_rating'],
	])('a step refused with %s says why, until the class moves', async (reason, key) => {
		send.mockResolvedValue({ ok: false, reason });
		show(gameAt(2));
		await press('needs-step-8');
		await press('needs-peek-go');
		expect(textOf('needs-status')).toBe(t(key));
		expect(peekedStep()).toBe(8);
		game = gameAt(3, 0, { seq: 2 });
		mounted.redraw();
		expect(textOf('needs-status')).toBe(t('needs.status.seated', { k: 0, n: 28 }));
	});

	it.each([
		[NEEDS_REFUSAL.tooFewProposals, 'needs.refusal.too_few_proposals'],
		[NEEDS_REFUSAL.noComparison, 'needs.refusal.no_comparison'],
	])('a game that compares keeps its own words for %s', async (reason, key) => {
		send.mockResolvedValue({ ok: false, reason });
		show(compareGameAt(2));
		await press('needs-step-8');
		await press('needs-peek-go');
		expect(textOf('needs-status')).toBe(t(key));
	});

	it('too few proposals to rate: the big button goes straight to the results', async () => {
		send.mockResolvedValue({ ok: false, reason: NEEDS_REFUSAL.tooFewProposals });
		show(gameAt(6, 1, { seq: 4 }));
		await press('needs-primary');
		expect(textOf('needs-status')).toBe(t('needs.refusal.too_few_to_rate'));
		expect(textOf('needs-primary')).toBe(t('needs.bar.to_results'));
	});

	it.each([
		[3, 'needs.bar.open_improve'],
		[4, 'needs.bar.open_rate_again'],
	])('inside the rating, part %i, the big button opens the next part', async (part, label) => {
		send.mockResolvedValue({ ok: true, seq: 9 });
		show(gameAt(7, part, { seq: 8 }));
		expect(textOf('needs-primary')).toBe(t(label));
		await press('needs-primary');
		expect(send).toHaveBeenCalledWith(expect.objectContaining({ action: 'openPart' }));
	});

	it('the last part of the rating opens the results, and handing out has nothing to press', () => {
		show(gameAt(7, 5));
		expect(textOf('needs-primary')).toBe(t('needs.bar.next', { name: t('step.results') }));
		show(gameAt(7, 2));
		expect(
			mounted.root.querySelector<HTMLButtonElement>('[data-testid="needs-primary"]')?.disabled,
		).toBe(true);
	});

	it('says that there are too few proposals to rate', () => {
		const work = { key: 'rate.dealing', status: 'failed', startedAt: 0, attempt: 3 };
		show(gameAt(7, 2, { seq: 50, work } as Partial<ClassNeedsGame>));
		expect(textOf('needs-status')).toBe(t('needs.rate.too_few'));
	});

	it('too few proposals to compare: the big button goes straight to the results', async () => {
		send.mockResolvedValue({ ok: false, reason: NEEDS_REFUSAL.tooFewProposals });
		show(compareGameAt(6, 1, { seq: 4 }));
		await press('needs-primary');
		expect(textOf('needs-status')).toBe(t('needs.refusal.too_few_proposals'));
		expect(textOf('needs-primary')).toBe(t('needs.bar.to_results'));
		send.mockClear().mockResolvedValue({ ok: true, seq: 5 });
		await press('needs-primary');
		expect(send).toHaveBeenCalledExactlyOnceWith({
			action: 'goTo',
			mainId: 'main1',
			stepIndex: 8,
			expectedSeq: 4,
		});
	});

	it('gives the focus back to the circle when the class moves before the server answers', async () => {
		let answer: (value: ClassNeedsResponse) => void = () => undefined;
		send.mockReturnValue(new Promise((done) => (answer = done)));
		show(gameAt(2, 0, { seq: 60 }));
		await press('needs-step-4');
		await press('needs-peek-go');
		closePeekOnMove();
		expect(document.activeElement?.id).toBe('needs-step-4');
		answer({ ok: true, seq: 61 });
		await vi.advanceTimersByTimeAsync(0);
	});

	it('back one step asks first, through the card of that step', async () => {
		show(gameAt(4));
		await press('needs-back');
		expect(peekedStep()).toBe(3);
		expect(send).not.toHaveBeenCalled();
	});

	it('says when the server could not make a step', () => {
		const work = { key: 'compare.dealing', status: 'failed', startedAt: 0, attempt: 3 };
		show(compareGameAt(7, 0, { seq: 50, work } as Partial<ClassNeedsGame>));
		expect(textOf('needs-status')).toBe(t('needs.compare.too_few'));
	});
});
