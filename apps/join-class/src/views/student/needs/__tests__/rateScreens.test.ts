// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import m from 'mithril';
import { classNeedId, textBody } from '@freedi/shared-types';
import type { ClassNeed, ClassNeedsGame, ClassTable, Statement } from '@freedi/shared-types';

const world = vi.hoisted(() => ({
	docs: {} as Record<string, Record<string, unknown> | undefined>,
	listeners: {} as Record<string, () => void>,
	student: vi.fn(),
	rateSet: vi.fn(),
}));
vi.mock('@/lib/firebase', () => ({
	db: {},
	doc: (_db: unknown, collection: string, id: string) => `${collection}/${id}`,
	updateDoc: vi.fn(),
	deleteField: () => 'DELETED',
}));
vi.mock('@/lib/resilientListeners', async (original) => ({
	...(await original<typeof import('@/lib/resilientListeners')>()),
	resilientOnSnapshot: (_kind: string, path: string, onNext: (snap: unknown) => void) => {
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
	classNeedsRateSet: world.rateSet,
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
import { needsStore } from '@/lib/needs/gameListeners';
import { mountSmoke } from '@/views/__tests__/mountSmoke';
import type { Mounted } from '@/views/__tests__/mountSmoke';
import { Rate } from '../steps/Rate';
import { Results } from '../steps/Results';

const TABLE = 'main1--1';
const HAND = 'classProposalRatings/main1--me';
const OURS = `classGroupProposals/${TABLE}`;
const CHOICE = 'classNeedChoices/main1--me';
const [RATE_STEP, RESULTS_STEP] = [7, 8];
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
const card = (key: string, set = 1, round = 1, more: Record<string, unknown> = {}) => ({
	key,
	body: textBody(`Plan ${key}`),
	round,
	set,
	at: 0,
	...more,
});
const hand = (cards: unknown[], ratings: Record<string, number> = {}, left = 0) => ({
	mainId: 'main1',
	uid: 'me',
	cards,
	ratings,
	missing: {},
	left,
	updatedAt: 1,
});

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
/** The part began `agoMs` ago, so the proposals could have been read. */
function show(step: number, part: number, change: Partial<ClassNeedsGame> = {}, agoMs = 60_000) {
	const base = gameAt(step, part, { ...GAME, ...change });
	const now = Date.now();
	game = {
		...base,
		enteredAt: now - agoMs,
		clock: { ...base.clock, partStartedAt: now - agoMs, endsAt: now + 90_000 },
	};
	needsStore.game = game;
	mounted?.redraw();
}
const arrives = (path: string, data?: Record<string, unknown>): void => {
	world.docs[path] = data;
	world.listeners[path]?.();
	mounted.redraw();
};
const face = (cardIndex: number, n: number): HTMLButtonElement =>
	all('rate-card')[cardIndex].querySelector<HTMLButtonElement>(`[data-testid="rate-face-${n}"]`)!;
const rating = (): void => {
	mounted = mountSmoke(() => m(Rate, { main, game }));
};

beforeEach(() => {
	vi.useFakeTimers();
	world.docs = {};
	world.listeners = {};
	world.student.mockReset().mockResolvedValue({ ok: true, seq: 1 });
	world.rateSet.mockReset().mockResolvedValue({ ok: true, seq: 1, dealt: 0, left: 0 });
	classState.mySubscription = { tableId: TABLE } as typeof classState.mySubscription;
	classState.table = { tableId: TABLE, mainId: 'main1', n: 1, nameIndex: 0 } as ClassTable;
});
afterEach(() => {
	mounted?.unmount();
	needsStore.game = null;
	classState.table = null;
	classState.mySubscription = null;
	vi.useRealTimers();
});

describe('rating the proposals', () => {
	it('says that the proposals are handed out, then shows them without a name or a number', () => {
		show(RATE_STEP, 3);
		rating();
		expect(find('rate-wait')?.textContent).toBe(t('needs.compare.dealing'));
		arrives(HAND, hand([card('a'), card('b'), card('c')]));
		expect(
			all('rate-card').map((one) => one.querySelector('.text-card__body')?.textContent),
		).toEqual(['Plan a', 'Plan b', 'Plan c']);
		expect(find('rate-state')?.textContent).toBe(t('needs.rate.progress', { n: 0, m: 3 }));
		expect(mounted.root.textContent).not.toContain('main1--2');
	});

	it('shows my three needs, in my order', () => {
		show(RATE_STEP, 3);
		rating();
		arrives(HAND, hand([card('a')]));
		arrives(CHOICE, { ranked: ['n3', 'n1', 'n2'], needsVersion: 1 });
		expect([...find('rate-my-needs')!.querySelectorAll('li')].map((li) => li.textContent)).toEqual([
			'Need 3',
			'Need 1',
			'Need 2',
		]);
	});

	it('lights a face at once, saves it, and keeps the card in its place', async () => {
		show(RATE_STEP, 3);
		rating();
		arrives(HAND, hand([card('a'), card('b')]));
		face(0, 5).click();
		await pass();
		expect(world.student).toHaveBeenCalledWith({
			action: 'rate',
			mainId: 'main1',
			key: 'a',
			value: 1,
		});
		expect(face(0, 5).getAttribute('aria-checked')).toBe('true');
		expect(all('rate-card')[0].dataset.key).toBe('a');
		expect(find('rate-state')?.textContent).toBe(t('needs.rate.progress', { n: 1, m: 2 }));
	});

	it('lets the faces rest until the proposal could be read', async () => {
		show(RATE_STEP, 3, {}, 0);
		rating();
		arrives(HAND, hand([card('a'), card('b')]));
		expect(face(0, 3).disabled).toBe(true);
		expect(all('rate-reading')).toHaveLength(1);
		await pass(3_100);
		expect(face(0, 3).disabled).toBe(false);
		expect(find('rate-reading')).toBeNull();
	});

	it('asks which need is missing only after a face, and saves one tap', async () => {
		show(RATE_STEP, 3);
		rating();
		arrives(HAND, hand([card('a'), card('b')], { a: 0.5 }));
		arrives(CHOICE, { ranked: ['n3'], needsVersion: 1 });
		expect(all('missing-ask')).toHaveLength(1);
		find('missing-ask')!.click();
		mounted.redraw();
		expect(all('missing-choice').map((one) => one.dataset.need)).toEqual([
			'n3',
			'n1',
			'n2',
			'n4',
			'none',
		]);
		all('missing-choice')[1].click();
		await pass();
		expect(world.student).toHaveBeenCalledWith({
			action: 'markMissing',
			mainId: 'main1',
			key: 'a',
			needId: 'n1',
		});
		expect(find('missing-ask')?.textContent).toBe(
			t('needs.rate.missing_picked', { need: 'Need 1' }),
		);
		expect(all('missing-choice')).toHaveLength(0);
	});

	it('offers more only when all in hand is rated, and asks the server for it', async () => {
		show(RATE_STEP, 3);
		rating();
		arrives(HAND, hand([card('a'), card('b')], { a: 1 }, 7));
		expect(find('rate-more')).toBeNull();
		arrives(HAND, hand([card('a'), card('b')], { a: 1, b: 0 }, 7));
		expect(find('rate-more')?.textContent).toBe(t('needs.rate.more', { n: 5 }));
		expect(find('rate-state')?.textContent).toBe(t('needs.rate.open'));
		find('rate-more')!.click();
		await pass();
		expect(world.rateSet).toHaveBeenCalledExactlyOnceWith('main1');
	});

	it('folds what was rated when more proposals come, and opens it to change a face', async () => {
		show(RATE_STEP, 3);
		rating();
		arrives(HAND, hand([card('a'), card('b')], { a: 1, b: 0 }, 3));
		arrives(HAND, hand([card('a'), card('b'), card('c', 2)], { a: 1, b: 0 }, 2));
		const folded = find('rate-folded')!;
		expect(folded.querySelector('summary')?.textContent).toBe(t('rate.rated_group', { n: 2 }));
		expect(folded.querySelectorAll('[data-testid="rate-card"]')).toHaveLength(2);
		expect(find('rate-list')!.querySelectorAll('[data-testid="rate-card"]')).toHaveLength(1);
		folded.querySelector<HTMLButtonElement>('[data-testid="rate-face-1"]')!.click();
		await pass();
		expect(world.student).toHaveBeenCalledWith(
			expect.objectContaining({ action: 'rate', value: -1 }),
		);
	});

	it('asks for a first set when the hand-out missed this phone', async () => {
		show(RATE_STEP, 3);
		rating();
		arrives(HAND, undefined);
		await pass();
		expect(world.rateSet).toHaveBeenCalledExactlyOnceWith('main1');
	});

	it('says once, above the list, that our own proposal is not in the rating', () => {
		show(RATE_STEP, 3);
		rating();
		arrives(HAND, hand([card('a')]));
		arrives(OURS, undefined);
		expect(find('rate-ours-out')?.textContent).toBe(t('needs.rate.ours_out'));
		arrives(OURS, {
			tableId: TABLE,
			sent: { body: textBody('Ours'), version: 1, sentAt: 1, sentBy: 'me', hash: 'h' },
			approved: { hash: 'h', at: 2, by: 'teacher' },
		});
		expect(find('rate-ours-out')).toBeNull();
	});

	it('rates again without the missing need, and marks a proposal that was improved', () => {
		show(RATE_STEP, 5);
		rating();
		arrives(HAND, hand([card('a'), card('n', 2, 2, { improved: true })], { a: 1 }));
		expect(find('missing-ask')).toBeNull();
		expect(all('rate-card')[0].textContent).toContain(t('needs.rate.changed'));
		expect(find('rate-state')?.textContent).toBe(t('needs.rate.progress', { n: 0, m: 1 }));
	});

	it('is read only after the time, with my own faces', async () => {
		show(RATE_STEP, 5);
		rating();
		arrives(HAND, hand([card('a', 1, 2)], { a: 0.5 }));
		game = { ...game, clock: { ...game.clock, endsAt: Date.now() - 1 } };
		needsStore.game = game;
		await pass(300);
		expect(face(0, 4).disabled).toBe(true);
		expect(face(0, 4).getAttribute('aria-checked')).toBe('true');
		expect(find('rate-state')?.textContent).toBe(t('needs.rate.over'));
	});

	it('says that there are too few proposals to rate', () => {
		const work = { key: 'rate.dealing', status: 'failed', startedAt: 0, attempt: 1 };
		show(RATE_STEP, 2, { work } as Partial<ClassNeedsGame>);
		rating();
		expect(find('rate-wait')?.textContent).toBe(t('needs.rate.too_few'));
	});
});

describe('improving our proposal', () => {
	const sent = {
		body: textBody('We clean on Sunday'),
		version: 1,
		sentAt: 1,
		sentBy: 'me',
		hash: 'h1',
	};
	const approved = { hash: 'h1', at: 2, by: 'teacher' };

	it('shows what the class misses in it, the most marked first, and never who', () => {
		show(RATE_STEP, 4);
		rating();
		arrives(OURS, {
			tableId: TABLE,
			sent,
			marks: { hash: 'h1', counts: { n2: 2, n4: 8 }, builtAt: Date.now() },
		});
		expect(all('marks-row').map((row) => row.textContent)).toEqual([
			`8${t('needs.improve.row', { n: 8, need: 'Need 4' })}`,
			`2${t('needs.improve.row', { n: 2, need: 'Need 2' })}`,
		]);
		expect(find('ours-live')?.textContent).toBe('We clean on Sunday');
	});

	it('says that the class marked nothing, and that the list is on its way', () => {
		show(RATE_STEP, 4);
		rating();
		arrives(OURS, { tableId: TABLE, sent, approved });
		expect(find('marks-panel')?.textContent).toContain(t('needs.improve.loading'));
		arrives(OURS, {
			tableId: TABLE,
			sent,
			approved,
			marks: { hash: 'h1', counts: {}, builtAt: Date.now() },
		});
		expect(find('marks-panel')?.textContent).toContain(t('needs.improve.none'));
	});

	it('has no list for a text that is not in the rating, and leaves the text open', () => {
		show(RATE_STEP, 4);
		rating();
		arrives(OURS, {
			tableId: TABLE,
			sent,
			entry: { hash: 'h1', state: 'returned', by: 'ai', checkedAt: 2 },
		});
		expect(find('marks-panel')).toBeNull();
		expect(find('rate-ours-out')?.textContent).toBe(t('needs.rate.ours_out'));
		expect(find('ours-notes')?.textContent).toBe(t('needs.ours.not_proposal'));
		expect(find('pen-take')).not.toBeNull();
	});
});

describe('the results of a game that rated', () => {
	const one = (tableId: string, score: number | null) => ({
		tableId,
		ranked: score !== null,
		...(score === null ? {} : { score }),
		n: 9,
		N: 12,
		faces: [0, 1, 2, 4, 2],
	});
	const results = (outcome: string, change: Record<string, unknown> = {}) => ({
		basis: 'consensus',
		order: [],
		winnerIds: [],
		winners: [],
		champions: {},
		goal: { share: 0.3, best: 0.42, reached: true },
		consensus: {
			outcome,
			leadingIds: [],
			proposals: [one('main1--2', 0.42), one(TABLE, 0.35)],
			minRatings: 3,
			students: 15,
		},
		computedAt: 1,
		needsVersion: 1,
		...change,
	});
	const shown = (found: Record<string, unknown>, podium?: ClassNeedsGame['podium']): void => {
		show(RESULTS_STEP, 1, { results: found, podium } as unknown as Partial<ClassNeedsGame>);
		mounted = mountSmoke(() => m(Results, { main, game }));
	};

	it('shows the winning proposal, then how our own did, without a place', () => {
		shown(
			results('winner', {
				winnerIds: ['main1--2'],
				winners: [{ tableId: 'main1--2', body: textBody('Their plan') }],
			}),
		);
		expect(find('result-class')?.dataset.outcome).toBe('winner');
		expect(find('result-top')?.textContent).toContain('Their plan');
		expect(find('result-top')?.textContent).toContain('+42');
		expect(all('podium-step').map((step) => step.dataset.place)).toEqual(['1', '2']);
		const ours = find('result-ours')!;
		expect(ours.textContent).toContain('+35');
		expect(ours.textContent).toContain(t('needs.results.rated', { n: 9, N: 12 }));
		expect(ours.querySelectorAll('[data-testid="face-split"] li')).toHaveLength(5);
		expect(find('result-praise')).toBeNull();
		expect(find('result-talk')?.textContent).toContain(t('needs.results.talk_agree'));
		expect(find('result-place')).toBeNull();
	});

	it('a phone does not tell the winner before the board, and tells a group its place', () => {
		const won = results('winner', {
			winnerIds: ['main1--2'],
			winners: [{ tableId: 'main1--2', body: textBody('Their plan') }],
		});
		shown(won, { shown: 0, at: 0 });
		expect(find('result-opening')?.textContent).toContain(t('needs.podium.look'));
		expect(find('result-our-place')).toBeNull();
		expect(mounted!.root.textContent).not.toMatch(/Their plan|\+42|\+35/);
		mounted!.unmount();
		shown(won, { shown: 1, at: 0 });
		expect(find('result-our-place')?.textContent).toContain(t('needs.podium.your_turn'));
		expect(mounted!.root.textContent).not.toContain('Their plan');
	});

	it('says who sits in my group, and nobody of another group', () => {
		const table = { tableId: TABLE, n: 1, memberUids: ['me', 'dana'] };
		classState.table = table as unknown as typeof classState.table;
		shown(results('winner', { winnerIds: ['main1--2'] }));
		expect(find('result-ours')?.textContent).toContain('Dana');
		expect(find('result-top')?.textContent).not.toContain('Dana');
		classState.table = null;
	});

	it('shows leading proposals as equals, and says that ours is one of them', () => {
		const found = results('leading');
		shown({ ...found, consensus: { ...found.consensus, leadingIds: ['main1--2', TABLE] } });
		expect(all('result-top')).toHaveLength(2);
		expect(find('result-praise')?.textContent).toBe(t('needs.results.ours_leading'));
	});

	it('says that the class does not agree yet', () => {
		shown(results('none'));
		expect(find('result-class')?.textContent).toBe(t('needs.results.none'));
		expect(all('result-top')).toHaveLength(0);
	});

	it('shows no score for a proposal without enough ratings, and why a group has none', () => {
		const found = results('none');
		shown({ ...found, consensus: { ...found.consensus, proposals: [one(TABLE, null)] } });
		expect(find('score-none')?.textContent).toBe(t('needs.results.too_few'));
		expect(find('score-number')).toBeNull();
		mounted.unmount();
		shown({ ...found, consensus: { ...found.consensus, proposals: [one('main1--2', 0.4)] } });
		expect(find('result-ours')?.textContent).toContain(t('needs.rate.ours_out'));
	});
});
