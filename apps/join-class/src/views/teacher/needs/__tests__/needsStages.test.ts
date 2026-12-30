// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import m from 'mithril';
import type { ClassLanguageFlag, ClassNeedsGame, Statement } from '@freedi/shared-types';
import type { RosterSubscription } from '@/lib/classroom/rosterPrivacy';

vi.mock('@/lib/firebase', () => ({}));
vi.mock('@/lib/needs/awayMarks', () => ({
	awayMarks: { all: null },
	watchAwayMarks: () => () => undefined,
}));
vi.mock('@/lib/sentry', () => ({ captureException: vi.fn() }));
const api = vi.hoisted(() => ({ classNeedsTeacher: vi.fn(), classNeedsStage: vi.fn() }));
vi.mock('@/lib/needs/api', () => ({ ...api, classNeedsStudent: vi.fn() }));

import { classState } from '@/lib/classroom/classState';
import { flagState } from '@/lib/classroom/languageFlags';
import { t } from '@/lib/i18n';
import { gameAt } from '@/lib/needs/__tests__/gameFixture';
import { needsStore } from '@/lib/needs/gameListeners';
import { stageCounts } from '@/lib/needs/stageCounts';
import { rawNeeds } from '@/lib/needs/rawNeeds';
import { mountSmoke } from '@/views/__tests__/mountSmoke';
import type { Mounted } from '@/views/__tests__/mountSmoke';
import { NeedsTexts } from '../NeedsTexts';
import { stageOf } from '../stages';

const raw = (uid: string, text: string, classNeedId?: string, needsVersion = 1) => ({
	id: `main1--${uid}`,
	need: { mainId: 'main1', uid, tableId: 't', text, sentAt: 1, classNeedId, needsVersion },
});
const needs = [
	{ needId: 'n1', text: 'Rest', sourceCount: 2 },
	{ needId: 'n2', text: 'Quiet', sourceCount: 1, uncheckedAt: 5 },
];

describe('the needs on the teacher’s screen', () => {
	let mounted: Mounted;
	let game: ClassNeedsGame;
	const text = (): string => mounted.root.textContent ?? '';
	const all = (id: string): HTMLElement[] => [
		...mounted.root.querySelectorAll<HTMLElement>(`[data-testid="${id}"]`),
	];
	const press = async (id: string, index = 0): Promise<void> => {
		all(id)[index].click();
		await new Promise((done) => setTimeout(done));
		mounted.redraw();
	};
	const stage = (step: number, part: number, change: Partial<ClassNeedsGame> = {}): void => {
		game = gameAt(step, part, change);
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
		HTMLDialogElement.prototype.showModal = function open() {
			this.open = true;
		};
		HTMLDialogElement.prototype.close = function close() {
			this.open = false;
		};
		api.classNeedsTeacher.mockReset().mockResolvedValue({ ok: true, seq: 1 });
		api.classNeedsStage.mockReset().mockResolvedValue({ seq: 1, picked: 4, picking: 6 });
		rawNeeds.all = [
			raw('dana', 'to rest', 'n1'),
			raw('omer', 'time to rest', 'n1'),
			raw('noa', 'silence', 'n2'),
			raw('maya', 'pizza'),
			raw('late', 'came later', undefined, 0),
		];
	});
	afterEach(() => mounted.unmount());

	it('counts the needs that come in, and shows none of them', () => {
		stage(4, 2);
		expect(all('needs-sent')[0].textContent).toContain('5');
		expect(text()).not.toContain('to rest');
	});

	it('says how many of the class wrote, and names those it waits for', () => {
		classState.rosterLoaded = true;
		classState.roster = ['dana', 'omer', 'yael'].map(
			(uid) =>
				({ userId: uid, user: { displayName: `Name ${uid}` } }) as unknown as RosterSubscription,
		);
		stage(4, 2);
		expect(all('needs-sent')[0].textContent).toContain('2/3');
		expect(all('needs-not-yet')[0].textContent).toContain('Name yael');
		expect(all('needs-not-yet')[0].textContent).not.toContain('Name dana');
		rawNeeds.all = [...(rawNeeds.all ?? []), raw('yael', 'to win')];
		mounted.redraw();
		expect(all('needs-sent')[0].textContent).toContain('3/3');
		expect(all('needs-not-yet')).toHaveLength(0);
		expect(text()).toContain(t('needs.stage.all_wrote'));
		classState.rosterLoaded = false;
		classState.roster = [];
	});

	it('shows the class’s needs, and the sentences of one without names when it is opened', async () => {
		stage(5, 1, { needs, needsState: 'proposed', needsVersion: 1 });
		expect(all('need-card')).toHaveLength(2);
		expect(all('need-card')[1].textContent).toContain(t('needs.review.look'));
		expect(text()).not.toContain('time to rest');
		await press('need-card');
		expect(text()).toContain('time to rest');
		expect(text()).not.toMatch(/dana|omer/);
		await press('need-split', 1);
		expect(api.classNeedsTeacher).toHaveBeenLastCalledWith({
			action: 'splitNeed',
			mainId: 'main1',
			rawNeedId: 'main1--omer',
		});
	});

	it('saves another wording, and tells why one is refused', async () => {
		stage(5, 1, { needs, needsState: 'proposed', needsVersion: 1 });
		await press('need-card', 1);
		expect(all('need-split')).toHaveLength(0);
		const box = all('need-wording')[0] as HTMLTextAreaElement;
		expect((all('need-save')[0] as HTMLButtonElement).disabled).toBe(true);
		box.value = 'A quiet place';
		box.dispatchEvent(new Event('input'));
		mounted.redraw();
		api.classNeedsTeacher.mockResolvedValue({ ok: false, reason: 'language' });
		await press('need-save');
		expect(api.classNeedsTeacher).toHaveBeenLastCalledWith({
			action: 'editNeed',
			mainId: 'main1',
			needId: 'n2',
			text: 'A quiet place',
		});
		expect(text()).toContain(t('needs.refusal.language'));
	});

	it('opens the sentences that joined no need, without one sent after the mix', async () => {
		stage(5, 1, { needs, needsState: 'proposed', needsVersion: 1 });
		expect(all('needs-unassigned')[0].textContent).toContain('1');
		await press('needs-unassigned');
		expect(text()).toContain('pizza');
		expect(text()).not.toContain('came later');
	});

	const failed = (rawCount: number): Partial<ClassNeedsGame> => ({
		work: { key: 'k', status: 'failed', startedAt: 1, attempt: 1 },
		mix: { status: 'failed', rawCount, attempt: 2 },
	});

	it('after a failed mix she mixes again, or ticks the needs herself', async () => {
		stage(5, 0, failed(5));
		expect(text()).toContain(t('needs.mix.failed'));
		await press('mix-again');
		expect(api.classNeedsTeacher).toHaveBeenLastCalledWith({
			action: 'mixAgain',
			mainId: 'main1',
		});
		await press('by-hand');
		const boxes = [...mounted.root.querySelectorAll<HTMLInputElement>('input[type=checkbox]')];
		boxes[1].click();
		boxes[3].click();
		mounted.redraw();
		await press('by-hand-done');
		expect(api.classNeedsTeacher).toHaveBeenLastCalledWith({
			action: 'pickNeedsByHand',
			mainId: 'main1',
			rawNeedIds: ['main1--omer', 'main1--maya'],
		});
	});

	it('when nobody wrote there is only more time to write', async () => {
		rawNeeds.all = [];
		stage(5, 0, failed(0));
		expect(text()).toContain(t('needs.mix.nobody'));
		expect(all('by-hand')).toHaveLength(0);
		await press('write-more');
		expect(api.classNeedsTeacher).toHaveBeenLastCalledWith({
			action: 'writeMore',
			mainId: 'main1',
		});
	});

	it('shows the needs while the class picks, and asks how many did', async () => {
		stage(5, 2, { needs, needsState: 'open', needsVersion: 1 });
		expect(text()).toContain('Quiet');
		await vi.waitFor(() => expect(stageCounts.picked).toBe(4));
		expect(text()).toContain(t('needs.stage.points', { a: 2, b: 1.5, c: 1 }));
	});

	it('says how many of the class picked, and names those it waits for', async () => {
		classState.rosterLoaded = true;
		classState.roster = ['dana', 'omer'].map(
			(uid) =>
				({ userId: uid, user: { displayName: `Name ${uid}` } }) as unknown as RosterSubscription,
		);
		const answer = (pickedUids?: string[]) => ({ seq: 1, picked: 1, picking: 2, pickedUids });
		api.classNeedsStage.mockResolvedValue(answer(['dana', 'gone']));
		const picking = { needs, needsState: 'open', needsVersion: 1 } as const;
		stage(5, 2, picking);
		expect(all('needs-picked')).toHaveLength(0);
		await vi.waitFor(() => expect(stageCounts.pickedUids).toHaveLength(2));
		mounted.redraw();
		expect(all('needs-picked')[0].textContent).toBe(t('needs.status.pick', { k: 1, n: 2 }));
		expect(all('needs-not-yet')[0].textContent).toContain('Name omer');
		expect(all('needs-not-yet')[0].textContent).not.toContain('Name dana');
		stageCounts.pickedUids = ['dana', 'omer'];
		mounted.redraw();
		expect(all('needs-not-yet')).toHaveLength(0);
		expect(text()).toContain(t('needs.stage.all_picked'));
		// A server that does not say who yet: no names, and nobody is called missing.
		stageCounts.pickedUids = null;
		mounted.redraw();
		expect(all('needs-picked')).toHaveLength(0);
		classState.rosterLoaded = false;
		classState.roster = [];
	});

	it('“what they wrote” has the names, by need, and what was refused', () => {
		classState.roster = ['dana', 'omer', 'noa', 'maya'].map(
			(uid) => ({ userId: uid, role: 'member', user: { displayName: uid } }) as RosterSubscription,
		);
		const flag = (kind: 'need' | 'proposal', words: string) =>
			({ flagId: words, uid: 'noa', kind, text: words }) as ClassLanguageFlag;
		flagState.flags = [flag('need', 'refused words'), flag('proposal', 'refused plan')];
		game = gameAt(5, 1, { needs, needsState: 'proposed', needsVersion: 1 });
		mounted = mountSmoke(() => m(NeedsTexts, { game }));
		// Who is in comes first (textsPeople.ts); the rest is what they wrote.
		const sections = [
			...mounted.root.querySelectorAll('section:not([data-testid="texts-people"])'),
		].map((el) => el.textContent);
		expect(sections[0]).toMatch(/1\. Rest.*danato rest.*omertime to rest/);
		expect(sections[2]).toContain('pizza');
		expect(sections[3]).toContain('refused words');
		expect(text()).toContain(t('needs.texts.warning'));
		expect(sections[3]).toContain('refused plan');
	});
});
