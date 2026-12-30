// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import m from 'mithril';
import { textBody } from '@freedi/shared-types';
import type {
	ClassGroupProposal,
	ClassNeedsGame,
	ClassTable,
	Statement,
} from '@freedi/shared-types';

vi.mock('@/lib/firebase', () => ({}));
vi.mock('@/lib/needs/awayMarks', () => ({
	awayMarks: { all: null },
	watchAwayMarks: () => () => undefined,
}));
vi.mock('@/lib/sentry', () => ({ captureException: vi.fn() }));
const api = vi.hoisted(() => ({ classNeedsTeacher: vi.fn(), classNeedsStage: vi.fn() }));
vi.mock('@/lib/needs/api', () => ({ ...api, classNeedsStudent: vi.fn() }));

import { classState } from '@/lib/classroom/classState';
import type { RosterSubscription } from '@/lib/classroom/rosterPrivacy';
import { t } from '@/lib/i18n';
import { compareGameAt, gameAt } from '@/lib/needs/__tests__/gameFixture';
import { groupName } from '@/lib/needs/groups';
import { groupProposals } from '@/lib/needs/groupProposals';
import { needsStore } from '@/lib/needs/gameListeners';
import { stageCounts } from '@/lib/needs/stageCounts';
import { mountSmoke } from '@/views/__tests__/mountSmoke';
import type { Mounted } from '@/views/__tests__/mountSmoke';
import { hideButton } from '../GroupSheet';
import { NeedsTexts } from '../NeedsTexts';
import { proposalFacts } from '../proposalFacts';
import { statusText } from '../statusLine';
import { stageOf } from '../stages';

const GAME = {
	needs: [
		{ needId: 'n1', text: 'Rest', sourceCount: 1, points: 3 },
		{ needId: 'n2', text: 'Quiet', sourceCount: 1, points: 1 },
	],
	needsVersion: 1,
	groups: [1, 2, 3].map((n) => ({ tableId: `t${n}`, n, nameIndex: n - 1, size: 2 })),
	sent: { t1: { sentAt: 1, version: 1 }, t2: { sentAt: 1, version: 1 } },
};
const proposal = (
	tableId: string,
	change: Partial<ClassGroupProposal> = {},
): ClassGroupProposal => ({
	mainId: 'main1',
	tableId,
	sent: { body: textBody(`Plan ${tableId}`), version: 1, sentAt: 1, sentBy: 'x', hash: tableId },
	...change,
});
const returned = (tableId: string) => ({
	entry: { hash: tableId, state: 'returned', by: 'ai', checkedAt: 2 },
});
const RATING = {
	round: 1,
	studentUids: ['a', 'b', 'c'],
	doneUids: ['a'],
	fewestRatings: 2,
	ratingsByTable: { t1: 7, t2: 2 },
	sameFace: 1,
};
const COUNTS = {
	joined: 3,
	ready: 0,
	chosen: 0,
	seated: 3,
	sent: 0,
	picked: 0,
	comparing: null,
};
const student = (uid: string, name: string): RosterSubscription =>
	({
		userId: uid,
		role: 'member',
		user: { displayName: name },
		needsReadyAt: 1,
	}) as unknown as RosterSubscription;

describe('the rating on the teacher’s screen', () => {
	let mounted: Mounted;
	let game: ClassNeedsGame;
	const all = (id: string): HTMLElement[] => [
		...mounted.root.querySelectorAll<HTMLElement>(`[data-testid="${id}"]`),
	];
	const said = (id: string): string => all(id)[0]?.textContent ?? '';
	const settle = async (): Promise<void> => {
		await new Promise((done) => setTimeout(done));
		mounted.redraw();
	};
	const stage = (found: ClassNeedsGame): void => {
		game = found;
		needsStore.game = game;
		mounted = mountSmoke(() =>
			m(stageOf(game), {
				main: {} as Statement,
				game,
				counts: null,
				joinUrl: '',
				code: undefined,
				onGroup: vi.fn(),
			}),
		);
	};

	beforeEach(() => {
		api.classNeedsTeacher.mockReset().mockResolvedValue({ ok: true, seq: 1 });
		api.classNeedsStage.mockReset().mockResolvedValue({ seq: 1, picked: 0, rating: RATING });
		groupProposals.all = [proposal('t1'), proposal('t2'), proposal('t3')];
		classState.rosterLoaded = true;
		classState.roster = [student('a', 'Avi'), student('b', 'Bella'), student('c', 'Chen')];
		classState.tables = [1, 2, 3].map(
			(n) => ({ tableId: `t${n}`, n, nameIndex: n - 1, memberUids: [] }) as unknown as ClassTable,
		);
	});
	afterEach(() => {
		mounted?.unmount();
		needsStore.game = null;
		groupProposals.all = null;
		classState.roster = [];
		classState.tables = [];
		classState.rosterLoaded = false;
		stageCounts.rating = null;
	});

	it('step 7 counts the groups that are ready and what holds the others, with no AI number', () => {
		groupProposals.all = [
			proposal('t1'),
			proposal('t2', returned('t2')),
			proposal('t3', { sent: undefined, draft: textBody('a start') }),
		];
		stage(gameAt(6, 1, GAME));
		expect(said('stage-sent')).toBe(t('needs.status.proposals', { k: 2, n: 3 }));
		expect(all('stage-count').map((line) => line.dataset.count)).toEqual([
			'needs.status.returned_one',
		]);
		expect(said('stage-best')).toBe('');
		expect(mounted.root.textContent).toContain(t('needs.stage.goal_agree'));
		expect(mounted.root.textContent).not.toContain('Plan');
		// On the stage a group is "sent" or nothing: "not a proposal yet" is said on its sheet.
		expect(all('stage-group').map((button) => button.textContent)).toEqual([
			`${groupName(0)} · ${t('needs.stage.group_sent')}`,
			groupName(1),
			groupName(2),
		]);
	});

	it('says that the proposals are handed out, or that there are too few', () => {
		stage(gameAt(7, 2, GAME));
		expect(said('stage-dealing')).toBe(t('needs.compare.dealing'));
		expect(statusText(game, null)).toBe(t('needs.compare.dealing'));
		mounted.unmount();
		const work = { key: 'rate.dealing', status: 'failed', startedAt: 0, attempt: 1 };
		stage(gameAt(7, 2, { ...GAME, work } as Partial<ClassNeedsGame>));
		expect(said('stage-dealing')).toBe(t('needs.rate.too_few'));
	});

	it('shows who rated and who did not, and never a text, a score or a face count', async () => {
		stage(gameAt(7, 3, GAME));
		expect(said('stage-rated')).toBe(t('needs.status.rated', { k: '…', n: '…', j: '…' }));
		await settle();
		expect(said('stage-rated')).toBe(t('needs.status.rated', { k: 1, n: 3, j: 2 }));
		expect(
			[...all('stage-not-rated')[0].querySelectorAll('li')].map((li) => li.textContent),
		).toEqual(['Bella', 'Chen']);
		expect(said('stage-same-face')).toBe(t('needs.stage.same_face_one', { k: 1 }));
		expect(mounted.root.textContent).not.toContain('Plan');
		expect(mounted.root.querySelector('[data-testid="face-split"]')).toBeNull();
		expect(
			statusText(game, {
				joined: 3,
				ready: 0,
				chosen: 0,
				seated: 3,
				sent: 0,
				picked: 0,
				comparing: null,
				rating: RATING,
			}),
		).toBe(t('needs.status.rated', { k: 1, n: 3, j: 2 }));
	});

	it('says "one rating" when a proposal has only one', async () => {
		const rating = { ...RATING, fewestRatings: 1 };
		api.classNeedsStage.mockResolvedValue({ seq: 1, picked: 0, rating });
		stage(gameAt(7, 3, GAME));
		await settle();
		expect(said('stage-rated')).toBe(t('needs.status.rated_one', { k: 1, n: 3, j: 1 }));
		expect(statusText(game, { ...COUNTS, rating })).toBe(said('stage-rated'));
	});

	it('names who sits in each group: while they improve, and beside every proposal at the results', () => {
		classState.tables = [
			{ tableId: 't1', n: 1, nameIndex: 0, memberUids: ['a', 'b'] },
			{ tableId: 't2', n: 2, nameIndex: 1, memberUids: ['c'] },
		] as unknown as ClassTable[];
		stage(gameAt(7, 4, GAME));
		expect(all('stage-group').map((button) => button.textContent)).toEqual([
			expect.stringContaining('Avi, Bella'),
			expect.stringContaining('Chen'),
			expect.any(String),
		]);
		mounted.unmount();
		stage(gameAt(8, 1, { ...GAME, results: results('winner', { winnerIds: ['t1'] }) }));
		expect(said('stage-top')).toContain('Avi, Bella');
		expect(said('stage-next')).toContain('Chen');
	});

	it('says that everyone rated', async () => {
		api.classNeedsStage.mockResolvedValue({
			seq: 1,
			picked: 0,
			rating: { ...RATING, doneUids: ['a', 'b', 'c'], sameFace: 0 },
		});
		stage(gameAt(7, 5, GAME));
		await settle();
		expect(said('stage-all-rated')).toBe(t('needs.stage.all_rated'));
		expect(all('stage-same-face')).toHaveLength(0);
	});

	it('the improve part counts the groups that sent a new text, and shows no group’s marks', async () => {
		const marks = (hash: string) => ({ marks: { hash, counts: { n1: 4 }, builtAt: 5 } });
		const sentAgain = { body: textBody('Better'), version: 2, sentAt: 9, sentBy: 'x', hash: 'new' };
		groupProposals.all = [
			proposal('t1', marks('t1')),
			proposal('t2', { ...marks('t2'), draft: textBody('another') }),
			proposal('t3', { ...marks('t3'), sent: sentAgain }),
		];
		stage(gameAt(7, 4, { ...GAME, enteredAt: 5 }));
		await settle();
		expect(said('stage-improved')).toBe(t('needs.status.improved', { k: 1, n: 3 }));
		expect(all('stage-group')).toHaveLength(3);
		expect(all('stage-count').map((line) => line.dataset.count)).toEqual([
			'needs.status.unsent_one',
		]);
		expect(mounted.root.textContent).not.toContain('Rest');
		expect(
			statusText(game, {
				joined: 3,
				ready: 0,
				chosen: 0,
				seated: 3,
				sent: 0,
				picked: 0,
				comparing: null,
				rating: stageCounts.rating,
			}),
		).toBe(t('needs.status.improved', { k: 1, n: 3 }));
	});

	const one = (tableId: string, score: number | null) => ({
		tableId,
		ranked: score !== null,
		...(score === null ? {} : { score }),
		n: 9,
		N: 12,
		faces: [0, 1, 2, 4, 2],
	});
	const results = (outcome: string, change: Record<string, unknown> = {}) =>
		({
			basis: 'consensus',
			order: [],
			winnerIds: [],
			winners: [],
			champions: {},
			goal: { share: 0.3, best: 0.42, reached: true },
			consensus: {
				outcome,
				leadingIds: [],
				proposals: [one('t1', 0.42), one('t2', 0.2), one('t3', null)],
				minRatings: 3,
				students: 15,
			},
			computedAt: 1,
			needsVersion: 1,
			...change,
		}) as unknown as ClassNeedsGame['results'];

	it('step 9 shows the winning proposal with its score and faces, and the podium, then the others', () => {
		stage(gameAt(8, 1, { ...GAME, results: results('winner', { winnerIds: ['t1'] }) }));
		expect(all('stage-outcome')[0].dataset.outcome).toBe('winner');
		const top = all('stage-top');
		expect(top).toHaveLength(1);
		expect(top[0].textContent).toContain('Plan t1');
		expect(top[0].textContent).toContain('+42');
		expect(top[0].textContent).toContain(t('needs.results.rated', { n: 9, N: 12 }));
		expect(top[0].querySelectorAll('[data-testid="face-split"] li')).toHaveLength(5);
		expect(said('stage-goal')).toContain(t('needs.results.reached_agree'));
		expect(said('stage-talk')).toContain(t('needs.results.talk_agree'));
		const others = [...all('stage-others')[0].querySelectorAll('li')].map((li) => li.textContent);
		// The second place stands on the podium, so it is not told again below.
		expect(said('stage-next')).toContain('Plan t2');
		expect(said('stage-next')).toContain('+20');
		expect(all('podium-step').map((step) => step.dataset.place)).toEqual(['1', '2']);
		expect(others).toHaveLength(1);
		expect(others[0]).toContain(t('needs.results.too_few'));
	});

	it('step 9 keeps the closed places secret, and opens one with its group and text', () => {
		const won = results('winner', { winnerIds: ['t1'] });
		stage(gameAt(8, 1, { ...GAME, results: won, podium: { shown: 0, at: 0 } }));
		expect(mounted.root.textContent).not.toMatch(/Plan|\+42/);
		expect(all('stage-goal')).toHaveLength(0);
		mounted.unmount();
		stage(gameAt(8, 1, { ...GAME, results: won, podium: { shown: 1, at: 0 } }));
		expect(said('stage-next')).toContain('Plan t2');
		expect(said('podium-line')).toBe(t('needs.podium.explain'));
		expect(mounted.root.textContent).not.toContain('Plan t1');
		mounted.unmount();
		stage(gameAt(8, 1, { ...GAME, results: won, podium: { shown: 2, at: 0 } }));
		expect(said('stage-top')).toContain('Plan t1');
		expect(all('stage-goal')).toHaveLength(1);
	});

	it('step 9 shows leading proposals as equals, or that the class does not agree', () => {
		const leading = results('leading');
		stage(
			gameAt(8, 1, {
				...GAME,
				results: { ...leading!, consensus: { ...leading!.consensus!, leadingIds: ['t1', 't2'] } },
			}),
		);
		expect(all('stage-top')).toHaveLength(2);
		expect(all('podium-step').map((step) => step.dataset.place)).toEqual(['1']);
		mounted.unmount();
		const none = results('none', { goal: { share: 0.3, best: -0.1, reached: false } });
		stage(gameAt(8, 1, { ...GAME, results: none }));
		expect(said('stage-outcome')).toBe(t('needs.results.none'));
		expect(all('podium')).toHaveLength(0);
		expect(said('stage-goal')).toContain(t('needs.results.not_reached_agree'));
		expect(said('stage-others')).toContain(t('needs.texts.proposals'));
		expect(said('stage-others')).not.toContain(t('needs.results.others'));
	});

	it('the stage shows the text that was rated, not one the group sent since', () => {
		const won = results('winner', { winnerIds: ['t1'] })!;
		const rated = won.consensus!.proposals.map((one) => ({
			...one,
			body: textBody(`Rated ${one.tableId}`),
		}));
		stage(
			gameAt(8, 1, {
				...GAME,
				results: { ...won, winners: [], consensus: { ...won.consensus!, proposals: rated } },
			}),
		);
		expect(said('stage-top')).toContain('Rated t1');
		expect(said('stage-next')).toContain('Rated t2');
		expect(mounted.root.textContent).not.toContain('Plan');
	});

	it('a game that compared opens its old results', () => {
		const compared = {
			basis: 'comparison',
			order: [{ tableId: 't1', place: 1, score: 3, cover: 0.75 }],
			winnerIds: ['t1'],
			champions: {},
			goal: { share: 0.8, best: 0.75, reached: false },
			computedAt: 1,
			needsVersion: 1,
		} as unknown as ClassNeedsGame['results'];
		stage(compareGameAt(8, 1, { ...GAME, results: compared }));
		expect(said('stage-winner')).toContain('Plan t1');
		expect(all('stage-outcome')).toHaveLength(0);
	});

	it('the group sheet says the state, how many ratings and what the class marked, in numbers', () => {
		groupProposals.all = [
			proposal('t1', { marks: { hash: 't1', counts: { n2: 5, n1: 1 }, builtAt: 1 } }),
			proposal('t2', returned('t2')),
		];
		stageCounts.rating = RATING;
		game = gameAt(7, 4, GAME);
		mounted = mountSmoke(() => m('div', proposalFacts(game, 't1')));
		expect(said('sheet-state')).toBe(
			`${t('needs.stage.group_sent')} · ${t('needs.sheet.ratings', { n: 7 })}`,
		);
		expect([...all('sheet-marks')[0].querySelectorAll('li')].map((li) => li.textContent)).toEqual([
			'5Quiet',
			'1Rest',
		]);
		expect(mounted.root.textContent).not.toContain('Plan');
	});

	const sheetOf = (change: Partial<ClassGroupProposal>, teacherCheck = true): void => {
		groupProposals.all = [proposal('t2', change)];
		const base = gameAt(7, 3, GAME);
		const { plan } = base;
		game = { ...base, plan: { ...plan, rules: { ...plan.rules, teacherCheck } } };
		mounted = mountSmoke(() =>
			m('div', [proposalFacts(game, 't2'), hideButton(game, { tableId: 't2' })]),
		);
	};

	it('without her check, "show" lets in a text the entry check returned', () => {
		sheetOf(returned('t2'), false);
		expect(said('sheet-state')).toBe(t('needs.sheet.not_proposal'));
		expect(said('hide-proposal')).toBe(t('needs.sheet.show_proposal'));
		all('hide-proposal')[0].click();
		expect(api.classNeedsTeacher).toHaveBeenCalledWith(
			expect.objectContaining({ action: 'hideProposal', tableId: 't2', hidden: false }),
		);
	});

	it('with her check, a returned text is never offered as "show"', () => {
		sheetOf({ ...returned('t2'), hiddenAt: 3 });
		expect(all('hide-proposal')).toHaveLength(0);
		mounted.unmount();
		sheetOf(returned('t2'));
		expect(said('hide-proposal')).toBe(t('needs.sheet.hide_proposal'));
	});

	it('"what they wrote" puts the proposal with the fewest ratings on top while the class rates', async () => {
		game = gameAt(7, 3, GAME);
		mounted = mountSmoke(() => m(NeedsTexts, { game }));
		await settle();
		const lines = all('check-item').map((li) => li.textContent);
		expect(lines[0]).toContain('Plan t2');
		expect(lines[0]).toContain(t('needs.sheet.ratings', { n: 2 }));
		expect(lines[1]).toContain(t('needs.sheet.ratings', { n: 7 }));
	});

	it('"what they wrote" shows the score from the results on', () => {
		game = gameAt(8, 1, { ...GAME, results: results('winner', { winnerIds: ['t1'] }) });
		mounted = mountSmoke(() => m(NeedsTexts, { game }));
		expect(all('texts-facts')[0].textContent).toContain('+42');
		expect(all('check-item')[2].textContent).not.toContain(t('needs.results.score'));
	});
});
