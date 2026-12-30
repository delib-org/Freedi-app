// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import m from 'mithril';
import type { ClassTable, Statement } from '@freedi/shared-types';
import type { RosterSubscription } from '@/lib/classroom/rosterPrivacy';

vi.mock('@/lib/firebase', () => ({}));
vi.mock('@/lib/sentry', () => ({ captureException: vi.fn() }));
const classNeedsTeacher = vi.hoisted(() => vi.fn(async () => ({ ok: true, seq: 1 })));
vi.mock('@/lib/needs/api', () => ({ classNeedsTeacher, classNeedsStudent: vi.fn() }));

import { classState } from '@/lib/classroom/classState';
import { t } from '@/lib/i18n';
import { clockTurns, gameAt } from '@/lib/needs/__tests__/gameFixture';
import { mountSmoke } from '@/views/__tests__/mountSmoke';
import type { Mounted } from '@/views/__tests__/mountSmoke';
import { GroupSheet } from '../GroupSheet';
import { GroupsStage } from '../GroupsStage';

const person = (uid: string): RosterSubscription =>
	({
		userId: uid,
		role: 'member',
		user: { displayName: uid },
		sidePickedAt: 1,
	}) as RosterSubscription;
const table = (n: number, memberUids: string[], writerUid?: string): ClassTable =>
	({ tableId: `main1--${n}`, n, nameIndex: n, memberUids, writerUid }) as ClassTable;

describe('the groups on the teacher’s screen', () => {
	let mounted: Mounted;
	const onGroup = vi.fn();
	const cards = (): HTMLElement[] => [
		...mounted.root.querySelectorAll<HTMLElement>('[data-testid="needs-group-card"]'),
	];

	beforeEach(() => {
		// jsdom has no modal dialogs.
		HTMLDialogElement.prototype.showModal = function open() {
			this.open = true;
		};
		HTMLDialogElement.prototype.close = function close() {
			this.open = false;
		};
		classState.tables = [table(1, ['dana', 'omer'], 'omer'), table(2, ['noa']), table(3, [])];
		classState.roster = ['dana', 'omer', 'noa', 'late'].map(person);
		classState.rosterLoaded = true;
	});
	afterEach(() => mounted.unmount());

	const stage = (
		step: number,
		change: Parameters<typeof gameAt>[2] = {},
		agoMs = 0,
		ownPace = false,
	) => {
		const now = Date.now() - agoMs;
		// Step 5 opens with the explanation: its round is the next part.
		const made = gameAt(step, step === 4 ? 1 : 0, change);
		const base = ownPace ? made : clockTurns(made);
		const game = { ...base, clock: { ...base.clock, partStartedAt: now, endsAt: now + 180_000 } };
		mounted = mountSmoke(() =>
			m(GroupsStage, {
				main: {} as Statement,
				game,
				counts: null,
				joinUrl: '',
				code: undefined,
				onGroup,
			}),
		);
	};

	it('lists the needs, the most important first, while the groups look for a solution', () => {
		const needs = [1, 5, 3].map((points, i) => ({
			needId: `n${i + 1}`,
			text: `Need ${i + 1}`,
			sourceCount: 1,
			points,
		}));
		stage(6, { needs });
		const list = mounted.root.querySelector('[data-testid="stage-priorities"]');
		expect([...list!.querySelectorAll('li')].map((row) => row.textContent)).toEqual([
			'1Need 2',
			'2Need 3',
			'3Need 1',
		]);
		mounted.unmount();
		stage(3, { needs });
		expect(mounted.root.querySelector('[data-testid="stage-priorities"]')).toBeNull();
	});

	it('shows a card for each group that has people, and who has none', () => {
		stage(3);
		expect(cards()).toHaveLength(2);
		expect(cards()[0].textContent).toContain('dana');
		expect(mounted.root.querySelector('[data-testid="needs-unseated"]')?.textContent).toContain(
			'late',
		);
		cards()[1].click();
		expect(onGroup).toHaveBeenCalledWith(2);
		expect(mounted.root.querySelector('.needs-groups__member--speaks')).toBeNull();
	});

	it('marks who speaks while the groups talk', () => {
		stage(4);
		const speaking = [...mounted.root.querySelectorAll('.needs-groups__member--speaks')];
		expect(speaking.map((el) => el.textContent)).toEqual(['dana']);
	});

	it('marks nobody by the clock when a student takes the turn by a press', () => {
		stage(4, {}, 0, true);
		expect(mounted.root.querySelector('.needs-groups__member--speaks')).toBeNull();
		mounted.unmount();
		const now = Date.now();
		classState.tables = [
			{
				...table(1, ['dana', 'omer']),
				pace: { visit: 0, partIndex: 1, spokenUids: [], speakerUid: 'omer', fromMs: now },
			},
		];
		stage(4, {}, 0, true);
		const speaking = [...mounted.root.querySelectorAll('.needs-groups__member--speaks')];
		expect(speaking.map((el) => el.textContent)).toEqual(['omer']);
	});

	it('marks nobody while the next student prepares', () => {
		stage(4, {}, 62_000);
		expect(mounted.root.querySelector('.needs-groups__member--speaks')).toBeNull();
	});

	it('the sheet moves a student, seats one without a group and frees the pen', async () => {
		const game = gameAt(6);
		mounted = mountSmoke(() => m(GroupSheet, { game, tableN: 1, onClose: vi.fn() }));
		const lists = [...mounted.root.querySelectorAll('select')];
		const pick = async (list: HTMLSelectElement, value: string): Promise<void> => {
			list.value = value;
			list.dispatchEvent(new Event('change'));
			await vi.waitFor(() => expect(classNeedsTeacher).toHaveBeenCalled());
			await Promise.resolve();
		};
		await pick(lists[0], 'main1--2');
		expect(classNeedsTeacher).toHaveBeenLastCalledWith({
			action: 'moveStudent',
			mainId: 'main1',
			uid: 'dana',
			toTableId: 'main1--2',
		});
		await new Promise((done) => setTimeout(done));
		await pick(lists[2], 'late');
		expect(classNeedsTeacher).toHaveBeenLastCalledWith({
			action: 'moveStudent',
			mainId: 'main1',
			uid: 'late',
			toTableId: 'main1--1',
		});
		await new Promise((done) => setTimeout(done));
		const free = [...mounted.root.querySelectorAll('button')].find(
			(button) => button.textContent === t('needs.sheet.free_pen'),
		);
		free?.click();
		expect(classNeedsTeacher).toHaveBeenLastCalledWith({
			action: 'freePen',
			mainId: 'main1',
			tableId: 'main1--1',
		});
	});
});
