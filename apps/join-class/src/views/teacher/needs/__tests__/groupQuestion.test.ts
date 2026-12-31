// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import m from 'mithril';
import type { ClassOwnQuestion, ClassTable, GroupChoice, Statement } from '@freedi/shared-types';
import type { RosterSubscription } from '@/lib/classroom/rosterPrivacy';

vi.mock('@/lib/firebase', () => ({}));
vi.mock('@/lib/needs/awayMarks', () => ({
	awayMarks: { all: null },
	watchAwayMarks: () => () => undefined,
}));
vi.mock('@/lib/sentry', () => ({ captureException: vi.fn() }));
const classNeedsTeacher = vi.hoisted(() => vi.fn(async () => ({ ok: true, seq: 1 })));
vi.mock('@/lib/needs/api', () => ({ classNeedsTeacher, classNeedsStudent: vi.fn() }));

import { classState } from '@/lib/classroom/classState';
import { t } from '@/lib/i18n';
import { clockTurns, questionsGameAt } from '@/lib/needs/__tests__/gameFixture';
import { ownQuestions } from '@/lib/needs/ownQuestions';
import { rawNeeds } from '@/lib/needs/rawNeeds';
import { mountSmoke } from '@/views/__tests__/mountSmoke';
import type { Mounted } from '@/views/__tests__/mountSmoke';
import { GroupSheet } from '../GroupSheet';
import { GroupsStage } from '../GroupsStage';
import { NeedsTexts } from '../NeedsTexts';

const OWN = { id: 'own1', text: 'A secret question' };
const table = (n: number, choice?: GroupChoice): ClassTable =>
	({
		tableId: `t${n}`,
		n,
		nameIndex: n,
		memberUids: ['dana', 'omer'],
		guiding: { visit: 1, rounds: choice ? { '0': choice } : {} },
	}) as unknown as ClassTable;

describe('the groups’ questions on the teacher’s screen', () => {
	let mounted: Mounted;
	const text = (): string => mounted.root.textContent ?? '';
	const cards = (): string[] =>
		[...mounted.root.querySelectorAll('[data-testid="needs-group-card"]')].map(
			(card) => card.textContent ?? '',
		);
	const hide = (): HTMLElement | null =>
		mounted.root.querySelector('[data-testid="hide-question"]');
	const stage = (part: number): void => {
		mounted = mountSmoke(() =>
			m(GroupsStage, {
				main: {} as Statement,
				game: clockTurns(questionsGameAt(part)),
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
		classNeedsTeacher.mockClear();
		classState.tables = [table(1, { key: 'q2' }), table(2, { own: OWN }), table(3)];
		classState.roster = [
			{ userId: 'dana', role: 'member', user: { displayName: 'Dana' } } as RosterSubscription,
		];
		rawNeeds.all = [];
	});
	afterEach(() => {
		mounted.unmount();
		classState.tables = [];
		ownQuestions.all = null;
		rawNeeds.all = null;
	});

	it('say who chose, without the question, while the groups choose', () => {
		stage(0);
		expect(text()).toContain(t('needs.stage.choose_question'));
		expect(cards()[0]).toContain(t('needs.stage.chose'));
		expect(cards()[2]).toContain(t('needs.stage.choosing'));
		expect(text()).not.toContain('Who decides?');
	});

	it('show the teacher’s questions, and never the words of a student', () => {
		stage(1);
		expect(cards()[0]).toContain('Who decides?');
		expect(cards()[1]).toContain(t('question.add_own'));
		expect(text()).not.toContain(OWN.text);
		// nobody chose: the group got the first one
		expect(cards()[2]).toContain('What is fair?');
	});

	it('let the teacher hide a student’s question from its sheet, without showing it', () => {
		mounted = mountSmoke(() =>
			m(GroupSheet, { game: questionsGameAt(1), tableN: 2, onClose: vi.fn() }),
		);
		expect(text()).not.toContain(OWN.text);
		hide()!.click();
		expect(classNeedsTeacher).toHaveBeenCalledWith({
			action: 'hideQuestion',
			mainId: 'main1',
			tableId: 't2',
			questionId: 'own1',
		});
	});

	it('have no hide button for a question of the teacher', () => {
		mounted = mountSmoke(() =>
			m(GroupSheet, { game: questionsGameAt(1), tableN: 1, onClose: vi.fn() }),
		);
		expect(text()).toContain('Who decides?');
		expect(hide()).toBeNull();
	});

	it('are read with their writer only in "what they wrote"', () => {
		const written = (questionId: string, words: string, tableId: string): ClassOwnQuestion => ({
			questionId,
			mainId: 'main1',
			uid: 'dana',
			tableId,
			text: words,
			visit: 1,
			round: 0,
			sentAt: 1,
			uncheckedAt: 1,
		});
		ownQuestions.all = [written('own1', OWN.text, 't2'), written('old', 'An older one', 't1')];
		mounted = mountSmoke(() => m(NeedsTexts, { game: questionsGameAt(1) }));
		const section = mounted.root.querySelector('[data-testid="texts-questions"]');
		expect(section?.textContent).toContain('Dana');
		expect(section?.textContent).toContain(OWN.text);
		expect(section?.textContent).toContain(t('needs.review.look'));
		expect(section?.querySelectorAll('[data-testid="hide-question"]')).toHaveLength(1);
		expect(text()).not.toContain(t('needs.texts.none'));
	});
});
