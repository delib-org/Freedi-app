// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import m from 'mithril';
import { GROUPS_BY, NEEDS_STEP_KEY } from '@freedi/shared-types';
import type { ClassNeedsGame, ClassTable, Statement } from '@freedi/shared-types';
import type { RosterSubscription } from '@/lib/classroom/rosterPrivacy';

vi.mock('@/lib/firebase', () => ({}));
vi.mock('@/lib/sentry', () => ({ captureException: vi.fn() }));
vi.mock('@/lib/needs/api', () => ({ classNeedsTeacher: vi.fn(), classNeedsStudent: vi.fn() }));

import { classState } from '@/lib/classroom/classState';
import { needsSnapshot, setNeedsRules } from '@/lib/classroom/needsSnapshotEdit';
import { t } from '@/lib/i18n';
import { gameAt } from '@/lib/needs/__tests__/gameFixture';
import { backNoteKey, bodyKey } from '@/lib/needs/teacherMoves';
import { mountSmoke } from '@/views/__tests__/mountSmoke';
import type { Mounted } from '@/views/__tests__/mountSmoke';
import { GroupsStage } from '../GroupsStage';

const person = (uid: string): RosterSubscription =>
	({
		userId: uid,
		role: 'member',
		user: { displayName: uid },
		sidePickedAt: 1,
	}) as RosterSubscription;

describe('the teacher where students open the groups', () => {
	let mounted: Mounted | undefined;
	const text = (): string => mounted?.root.textContent ?? '';

	beforeEach(() => {
		classState.tables = [];
		classState.roster = ['dana', 'omer', 'noa'].map(person);
		classState.rosterLoaded = true;
	});
	afterEach(() => {
		mounted?.unmount();
		mounted = undefined;
	});

	const stage = (): void => {
		const base = gameAt(3, 0, { groups: [] });
		const game: ClassNeedsGame = {
			...base,
			plan: { ...base.plan, rules: { ...base.plan.rules, groupsBy: GROUPS_BY.students } },
		};
		mounted = mountSmoke(() =>
			m(GroupsStage, {
				main: {} as Statement,
				game,
				counts: null,
				joinUrl: '',
				code: undefined,
				onGroup: vi.fn(),
			}),
		);
	};

	it('says what to do and how many are left, without names, before any group', () => {
		stage();
		expect(text()).toContain(t('needs.stage.open_groups'));
		expect(text()).toContain(t('needs.stage.none_count', { n: 3 }));
		expect(text()).not.toContain('dana');
		expect(text()).not.toContain(t('needs.group.dealing'));
	});

	it('shows how full a group is, without a table number, a side note or a code', () => {
		classState.tables = [
			{
				tableId: 'main1--1',
				n: 1,
				nameIndex: 0,
				memberUids: ['dana', 'omer'],
				groupCode: '4821',
			} as ClassTable,
		];
		stage();
		const { tableSize } = gameAt(3, 0).plan.rules;
		expect(text()).toContain(t('needs.group.count', { n: 2, max: tableSize }));
		expect(text()).toContain(t('needs.stage.none_count', { n: 1 }));
		expect(text()).not.toContain(t('table.number', { n: 1 }));
		expect(text()).not.toContain(t('needs.stage.groups_note'));
		expect(text()).not.toContain('4821');
	});

	it('gives two step cards and one back note their own words', () => {
		expect(bodyKey(NEEDS_STEP_KEY.tables, true)).toBe('needs.peek.tables.body_students');
		expect(bodyKey(NEEDS_STEP_KEY.side, true)).toBe('needs.peek.side.body_students');
		expect(bodyKey(NEEDS_STEP_KEY.needs, true)).toBe(bodyKey(NEEDS_STEP_KEY.needs));
		expect(backNoteKey(NEEDS_STEP_KEY.tables, true)).toBe('needs.peek.back.tables_students');
		expect(backNoteKey(NEEDS_STEP_KEY.tables)).toBe('needs.peek.back.tables');
	});

	it('saves the choice of the plan, the computer being the unsaved default', () => {
		const chosen = setNeedsRules(needsSnapshot(), { groupsBy: GROUPS_BY.students });
		expect(chosen.settings.groupsBy).toBe(GROUPS_BY.students);
		const back = setNeedsRules(chosen, { groupsBy: GROUPS_BY.computer });
		expect(back.settings).not.toHaveProperty('groupsBy');
		expect(setNeedsRules(chosen, { tableSize: 3 }).settings.groupsBy).toBe(GROUPS_BY.students);
	});
});
