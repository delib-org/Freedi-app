// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import m from 'mithril';
import type {
	ClassNeedsGame,
	ClassTable,
	GroupChoice,
	Statement,
	StatementSubscription,
} from '@freedi/shared-types';

vi.mock('@/lib/firebase', () => ({ db: {}, doc: vi.fn() }));
vi.mock('@/lib/resilientListeners', async (original) => ({
	...(await original<typeof import('@/lib/resilientListeners')>()),
	resilientOnSnapshot: () => () => undefined,
}));
vi.mock('@/lib/sentry', () => ({ captureException: vi.fn() }));
vi.mock('@/lib/needs/readiness', () => ({ markPhoneReady: vi.fn() }));
vi.mock('@/lib/classroom/studentWrites', () => ({
	setMySide: vi.fn(),
	ensureMemberSubscription: vi.fn(),
}));
vi.mock('@/lib/user', async (original) => ({
	...(await original<typeof import('@/lib/user')>()),
	getUserState: () => ({ user: { uid: 'me' } }),
}));
vi.mock('../../c2/rosterWatch', () => ({
	watchTableRoster: () => ({ subs: [], ready: true, sync: vi.fn(), stop: vi.fn() }),
}));
const classNeedsStudent = vi.hoisted(() => vi.fn());
vi.mock('@/lib/needs/api', () => ({ classNeedsStudent, classNeedsTeacher: vi.fn() }));

import { classState } from '@/lib/classroom/classState';
import { t } from '@/lib/i18n';
import { clockTurns, gameAt, questionsGameAt } from '@/lib/needs/__tests__/gameFixture';
import { needsStore } from '@/lib/needs/gameListeners';
import { mountSmoke } from '@/views/__tests__/mountSmoke';
import type { Mounted } from '@/views/__tests__/mountSmoke';
import { NeedsStage } from '../NeedsStage';
import { prefetchGame } from '../prefetch';

const main = { statementId: 'main1', statementSettings: {} } as unknown as Statement;
const TABLE = 'main1--2';
const groups = [{ tableId: TABLE, n: 2, nameIndex: 0, size: 2 }];
/** Longer than the guard against a finger that was on its way to the screen before. */
const SETTLED_MS = 1_000;

describe('a group chooses its question and talks about it', () => {
	let mounted: Mounted;
	const text = (): string => mounted.root.textContent ?? '';
	const find = <T extends HTMLElement>(id: string): T | null =>
		mounted.root.querySelector<T>(`[data-testid="${id}"]`);
	const choices = (): HTMLButtonElement[] => [
		...mounted.root.querySelectorAll<HTMLButtonElement>('[data-testid="question-choice"]'),
	];
	const show = (game: ClassNeedsGame): void => {
		const now = Date.now();
		const clock = { ...game.clock, partStartedAt: now, endsAt: now + game.clock.plannedMs };
		needsStore.game = { ...clockTurns(game), groups, enteredAt: now, clock };
		mounted.redraw();
	};
	const groupHas = (rounds: Record<string, GroupChoice>, memberUids = ['me', 'dana']): void => {
		classState.table = {
			tableId: TABLE,
			n: 2,
			nameIndex: 0,
			memberUids,
			guiding: { visit: 1, rounds },
		} as unknown as ClassTable;
		mounted.redraw();
	};
	const settle = async (ms = SETTLED_MS): Promise<void> => {
		await vi.advanceTimersByTimeAsync(ms);
		mounted.redraw();
	};
	const type = (value: string): void => {
		const area = find<HTMLTextAreaElement>('question-text')!;
		area.value = value;
		area.dispatchEvent(new Event('input'));
		mounted.redraw();
	};

	beforeEach(async () => {
		await prefetchGame();
		vi.useFakeTimers();
		localStorage.clear();
		classNeedsStudent.mockReset().mockResolvedValue({ ok: true, seq: 1 });
		classState.mySide = null;
		classState.mySubscription = { userId: 'me', tableId: TABLE } as StatementSubscription;
		Object.assign(needsStore, {
			mainId: 'main1',
			game: null,
			live: true,
			waitingSince: Date.now(),
		});
		mounted = mountSmoke(() => m(NeedsStage, { main }));
		groupHas({});
	});
	afterEach(() => {
		mounted.unmount();
		vi.useRealTimers();
		classState.mySubscription = null;
		classState.table = null;
	});

	it('takes one tap, and says for which round it was', async () => {
		show(questionsGameAt(0));
		expect(text()).toContain(t('needs.questions.round', { n: 1, max: 2 }));
		expect(choices()).toHaveLength(2);
		await settle();
		choices()[1].click();
		expect(classNeedsStudent).toHaveBeenCalledWith({
			action: 'chooseQuestion',
			mainId: 'main1',
			tableId: TABLE,
			round: 0,
			key: 'q2',
		});
		groupHas({ '0': { key: 'q2' } });
		await settle();
		expect(find('group-question')?.textContent).toContain('Who decides?');
		expect(text()).toContain(t('needs.questions.think'));
		expect(find('question-taken')).toBeNull();
	});

	it('does not take a tap in the first moment of the screen', () => {
		show(questionsGameAt(0));
		choices()[0].click();
		expect(classNeedsStudent).not.toHaveBeenCalled();
	});

	it('tells who tapped too late that another one chose, and never who', async () => {
		show(questionsGameAt(0));
		await settle();
		classNeedsStudent.mockResolvedValueOnce({ ok: false, reason: 'question-taken' });
		choices()[1].click();
		groupHas({ '0': { key: 'q1' } });
		await settle();
		expect(find('question-taken')?.textContent).toBe(t('needs.questions.taken'));
		expect(text()).not.toContain(t('turn.action_failed'));
	});

	it('says that a tap did not go through, and lets the student try again', async () => {
		show(questionsGameAt(0));
		await settle();
		classNeedsStudent.mockRejectedValueOnce(new Error('offline'));
		choices()[0].click();
		await settle();
		expect(text()).toContain(t('turn.action_failed'));
		expect(choices()[0].disabled).toBe(false);
	});

	it('sends a question of their own, and keeps a refused one in the field', async () => {
		show(questionsGameAt(0));
		find('question-own')!.click();
		mounted.redraw();
		type('Why us?');
		classNeedsStudent.mockResolvedValueOnce({ ok: false, reason: 'language' });
		find('question-send')!.click();
		await settle();
		expect(classNeedsStudent).toHaveBeenCalledWith({
			action: 'askOwnQuestion',
			mainId: 'main1',
			tableId: TABLE,
			round: 0,
			text: 'Why us?',
		});
		expect(text()).toContain(t('needs.questions.refused'));
		expect(find<HTMLTextAreaElement>('question-text')?.value).toBe('Why us?');
	});

	it('offers in the next round what was not sent in this one', async () => {
		show(questionsGameAt(0));
		find('question-own')!.click();
		mounted.redraw();
		type('Why us?');
		groupHas({ '0': { key: 'q1' } });
		expect(find('question-taken')).not.toBeNull();
		show(questionsGameAt(1));
		show(questionsGameAt(2));
		expect(choices().map((row) => row.textContent)).toEqual(['Who decides?']);
		find('question-own')!.click();
		mounted.redraw();
		expect(find<HTMLTextAreaElement>('question-text')?.value).toBe('Why us?');
		expect(classNeedsStudent).not.toHaveBeenCalled();
	});

	it('has no place to write when the teacher did not allow it', () => {
		const guiding = { ...questionsGameAt(0).guiding!, allowOwn: false };
		show(questionsGameAt(0, undefined, { guiding }));
		expect(find('question-own')).toBeNull();
	});

	it('opens the field once all the teacher’s questions were asked', () => {
		groupHas({ '0': { key: 'q1' }, '1': { key: 'q2' } });
		show(questionsGameAt(4, { questionRounds: 3 }));
		expect(find('question-text')).not.toBeNull();
		expect(text()).toContain(t('turn.questions_used'));
	});

	it('talks about a question even when nobody chose one, and says so', () => {
		show(questionsGameAt(1));
		const card = find('group-question')?.textContent;
		expect(card).toContain('What is fair?');
		expect(card).toContain(t('needs.questions.auto'));
		expect(find('needs-speaker')?.textContent).toContain(t('needs.round.question_prompt'));
	});

	it('says that the teacher changed the question', () => {
		groupHas({ '0': { hiddenAt: 5 } });
		show(questionsGameAt(0));
		expect(text()).toContain(t('needs.questions.replaced'));
		expect(choices()).toHaveLength(2);
		show(questionsGameAt(1));
		expect(find('group-question')?.textContent).toContain(t('needs.questions.replaced'));
	});

	it('has no turns for a student alone in the group', () => {
		groupHas({ '0': { key: 'q1' } }, ['me']);
		show(questionsGameAt(1));
		expect(text()).toContain(t('needs.questions.solo'));
		expect(find('needs-speaker')).toBeNull();
	});

	it('leaves the rounds of the other steps as they were', () => {
		show(gameAt(4, 1));
		expect(find('group-question')).toBeNull();
		expect(text()).toContain(t('needs.round.talk_prompt'));
	});
});
