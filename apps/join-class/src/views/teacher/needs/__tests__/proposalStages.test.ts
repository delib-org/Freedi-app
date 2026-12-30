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
import { compareGameAt } from '@/lib/needs/__tests__/gameFixture';
import { groupProposals } from '@/lib/needs/groupProposals';
import { needsStore } from '@/lib/needs/gameListeners';
import { mountSmoke } from '@/views/__tests__/mountSmoke';
import type { Mounted } from '@/views/__tests__/mountSmoke';
import { NeedsTexts } from '../NeedsTexts';
import { statusText } from '../statusLine';
import { stageOf } from '../stages';

const GAME = {
	needs: [
		{ needId: 'n1', text: 'Rest', sourceCount: 1, points: 3 },
		{ needId: 'n2', text: 'Quiet', sourceCount: 1, points: 1 },
	],
	needsVersion: 1,
	groups: [1, 2, 3].map((n) => ({ tableId: `t${n}`, n, nameIndex: n - 1, size: 3 })),
	sent: { t1: { sentAt: 1, version: 1 }, t2: { sentAt: 1, version: 1 } },
};
const proposal = (
	tableId: string,
	coverage: Record<string, number>,
	change: Partial<ClassGroupProposal> = {},
): ClassGroupProposal => ({
	mainId: 'main1',
	tableId,
	sent: { body: textBody(`Plan ${tableId}`), version: 1, sentAt: 1, sentBy: 'x', hash: tableId },
	check: {
		hash: tableId,
		body: textBody(`Plan ${tableId}`),
		coverage,
		checkedAt: 1,
		needsVersion: 1,
	},
	...change,
});

describe('steps 7 to 9 on the teacher’s screen', () => {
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
	const onGroup = vi.fn();
	const stage = (step: number, part: number, change: Partial<ClassNeedsGame> = {}): void => {
		game = compareGameAt(step, part, { ...GAME, ...change });
		needsStore.game = game;
		mounted = mountSmoke(() =>
			m(stageOf(game), {
				main: {} as Statement,
				game,
				counts: null,
				joinUrl: '',
				code: undefined,
				onGroup,
			}),
		);
	};

	beforeEach(() => {
		api.classNeedsTeacher.mockReset().mockResolvedValue({ ok: true, seq: 1 });
		api.classNeedsStage
			.mockReset()
			.mockResolvedValue({ seq: 1, picked: 0, picking: 0, comparing: { dealt: 9, done: 4 } });
		groupProposals.all = [proposal('t1', { n1: 1 }), proposal('t2', { n2: 1 })];
	});
	afterEach(() => {
		mounted?.unmount();
		needsStore.game = null;
		groupProposals.all = null;
	});

	it('shows the best proposal against the goal, and names no group beside a number', () => {
		stage(6, 1);
		expect(said('stage-best')).toBe('75%');
		expect(said('stage-sent')).toBe(t('needs.status.proposals', { k: 2, n: 3 }));
		expect(statusText(game, null)).toBe(t('needs.status.proposals', { k: 2, n: 3 }));
		all('stage-group')[1].click();
		expect(onGroup).toHaveBeenCalledWith(2);
		expect(mounted.root.textContent).not.toContain('Plan');
	});

	it('counts only what was sent as it was checked, and is not hidden', () => {
		groupProposals.all = [
			proposal('t1', { n1: 1 }, { hiddenAt: 5 }),
			{ ...proposal('t2', { n1: 1 }), check: { ...proposal('t2', { n1: 1 }).check!, hash: 'old' } },
			proposal('t3', { n2: 1 }),
		];
		stage(6, 1);
		expect(said('stage-best')).toBe('25%');
		groupProposals.all = [];
		mounted.redraw();
		expect(said('stage-best')).toBe('—');
	});

	it('weighs every need the same when the class skipped the pick', () => {
		stage(6, 1, { needs: GAME.needs.map((need) => ({ ...need, points: undefined })) });
		expect(said('stage-best')).toBe('50%');
	});

	it('counts who finished to compare', async () => {
		stage(7, 1);
		await settle();
		expect(said('stage-compared')).toBe(t('needs.status.compared', { k: 4, n: 9 }));
	});

	it('names those who have not finished comparing, and nothing they placed', async () => {
		classState.rosterLoaded = true;
		classState.roster = ['dana', 'omer'].map(
			(uid) =>
				({
					userId: uid,
					user: { displayName: `Name ${uid}` },
					needsReadyAt: uid === 'dana' ? 1 : undefined,
				}) as unknown as RosterSubscription,
		);
		api.classNeedsStage.mockResolvedValue({
			seq: 1,
			picked: 0,
			picking: 0,
			comparing: { dealt: 2, done: 1, waitingUids: ['omer'] },
		});
		stage(7, 1);
		await settle();
		expect(said('needs-not-yet')).toContain('Name omer');
		expect(said('needs-not-yet')).toContain(t('needs.waited.phone'));
		expect(said('needs-not-yet')).not.toContain('Name dana');
		classState.rosterLoaded = false;
		classState.roster = [];
	});

	it('does not wait for a group that everyone left', () => {
		const left = { ...GAME.groups[2], size: 0 };
		stage(6, 1, { groups: [GAME.groups[0], GAME.groups[1], left] });
		expect(said('needs-not-yet')).toBe('');
		expect(mounted.root.textContent).toContain(t('needs.stage.all_sent'));
	});

	it('says who sits in a group wherever its name stands', () => {
		classState.rosterLoaded = true;
		classState.roster = ['dana', 'omer'].map(
			(uid) =>
				({ userId: uid, user: { displayName: `Name ${uid}` } }) as unknown as RosterSubscription,
		);
		classState.tables = [
			{ tableId: 't2', n: 2, nameIndex: 1, memberUids: ['omer', 'dana'] },
		] as unknown as ClassTable[];
		const members = 'Name omer, Name dana';
		stage(6, 1);
		expect(all('stage-group')[1].textContent).toContain(members);
		mounted.unmount();
		stage(8, 1, {
			results: {
				basis: 'comparison',
				order: [],
				winnerIds: ['t2'],
				champions: { n1: ['t2'] },
				goal: { share: 0.8, best: 0.75, reached: false },
				computedAt: 1,
				needsVersion: 1,
			},
		});
		expect(said('stage-winner')).toContain(members);
		expect(said('stage-champions')).toContain(members);
		classState.rosterLoaded = false;
		classState.roster = [];
		classState.tables = [];
	});

	it('opens at the results every group’s proposal with what it answers and does not', () => {
		HTMLDialogElement.prototype.showModal = function open() {
			this.open = true;
		};
		groupProposals.all = [
			proposal('t1', { n1: 1 }),
			proposal('t2', {}, { check: undefined }),
			proposal('t3', { n2: 1 }, { hiddenAt: 5 }),
		];
		const results = {
			basis: 'comparison',
			order: [],
			winnerIds: ['t2'],
			champions: {},
			goal: { share: 0.8, best: 0.75, reached: false },
			computedAt: 1,
			needsVersion: 1,
		};
		stage(8, 1, { results });
		expect(all('group-proposal')).toHaveLength(0);
		all('all-proposals')[0].click();
		mounted.redraw();
		const [first, second] = all('group-proposal');
		expect(all('group-proposal')).toHaveLength(2);
		expect(first.textContent).toContain('Plan t1');
		expect(first.textContent).toContain(t('needs.ours.answers', { n: 1, total: 2 }));
		expect(first.querySelector('[data-testid="needs-answered"]')?.textContent).toContain('Rest');
		expect(first.querySelector('[data-testid="needs-unanswered"]')?.textContent).toContain('Quiet');
		expect(second.textContent).toContain(t('needs.stage.not_checked'));
		expect(second.textContent).not.toContain(t('needs.ours.answers', { n: 0, total: 2 }));
	});

	it('links no group to its proposal before the results', () => {
		stage(6, 1);
		expect(all('all-proposals')).toHaveLength(0);
	});

	it('says when there is nothing to compare', () => {
		stage(7, 0, { work: { key: 'k', status: 'failed', startedAt: 1 } } as never);
		expect(said('stage-dealing')).toBe(t('needs.compare.too_few'));
	});

	it('shows the winner with its text, the champions, the goal and what to talk about', () => {
		const results = {
			basis: 'comparison',
			order: [],
			winnerIds: ['t2'],
			champions: { n1: ['t1', 't3'] },
			goal: { share: 0.8, best: 0.75, reached: false },
			talkNeedId: 'n2',
			computedAt: 1,
			needsVersion: 1,
		};
		stage(8, 1, { results });
		expect(said('stage-winner')).toContain('Plan t2');
		expect(said('stage-champions')).toContain('Rest');
		expect(said('stage-champions')).not.toContain('Quiet');
		expect(said('stage-goal')).toContain(t('needs.results.not_reached', { n: 75 }));
		expect(said('stage-talk')).toContain('Quiet');
		mounted.unmount();
		stage(8, 1, {
			results: {
				...results,
				winners: [{ tableId: 't2', body: textBody('Plan t2'), answered: ['n2'] }],
			},
		});
		expect(said('stage-why')).toContain(t('needs.ours.answers', { n: 1, total: 2 }));
		expect(said('winner-reason')).toContain(t('needs.results.why_theirs'));
	});

	it('lets the teacher read the proposals by group, and hide one', async () => {
		game = compareGameAt(6, 1, GAME);
		mounted = mountSmoke(() => m(NeedsTexts, { game }));
		expect(said('texts-proposals')).toContain('Plan t1');
		all('hide-proposal')[0].click();
		await settle();
		expect(api.classNeedsTeacher).toHaveBeenCalledWith({
			action: 'hideProposal',
			mainId: 'main1',
			tableId: 't1',
			hidden: true,
		});
	});
});
