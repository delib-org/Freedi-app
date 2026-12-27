import { groupQuestionOf } from '@freedi/shared-types';
import type { ClassGameSnapshot, ClassTable } from '@freedi/shared-types';
import { checkLanguage } from '../../../fn_profanityChecker';
import { deleteNeedsGame } from '../../deleteRemoved/needsGameDelete';
import { newGame } from '../engine/newGame';
import { GroupsWorld, tableOf } from './groupsWorld';
import { MAIN, NEEDS_SNAPSHOT, STUDENT, T0 } from './needsWorld';

jest.mock('../../../utils/errorHandling', () => ({
	...jest.requireActual('../../../utils/errorHandling'),
	logError: jest.fn(),
}));
jest.mock('../../../fn_profanityChecker', () => ({ checkLanguage: jest.fn() }));

const language = jest.mocked(checkLanguage);

/** Two groups at the choosing of the first round. */
class QuestionsWorld extends GroupsWorld {
	constructor(settings: ClassGameSnapshot['settings'] = {}) {
		super(2);
		const game = newGame(
			MAIN,
			{
				...NEEDS_SNAPSHOT,
				questions: [
					...NEEDS_SNAPSHOT.questions,
					{ key: 'q1', text: 'Who pays?', order: 1 },
					{ key: 'q2', text: 'Who gains?', order: 2 },
				],
				settings: { ...NEEDS_SNAPSHOT.settings, questionRounds: 2, ...settings },
			},
			T0,
		);
		this.setGame({ plan: game?.plan, guiding: game?.guiding, needsState: 'open' });
		this.enter('guiding', 0, T0);
	}

	table(n = 1): ClassTable {
		return this.fake.read(`classTables/${tableOf(n)}`) as unknown as ClassTable;
	}

	question(n = 1) {
		return groupQuestionOf(this.game(), this.table(n));
	}

	chooses(uid: string, key: string, round = 0, n = 1) {
		return this.student(uid, { action: 'chooseQuestion', tableId: tableOf(n), round, key });
	}

	asks(uid: string, text: string, round = 0) {
		return this.student(uid, { action: 'askOwnQuestion', tableId: tableOf(1), round, text });
	}

	hides(questionId: string) {
		return this.teacher({ action: 'hideQuestion', tableId: tableOf(1), questionId });
	}

	opensPart() {
		return this.teacher({ action: 'openPart', expectedSeq: this.game().seq });
	}

	owns() {
		return this.fake.list('classOwnQuestions');
	}
}

const refused = (reason: string) => ({ ok: false, reason });

beforeEach(() => {
	jest.clearAllMocks();
	language.mockResolvedValue('clean');
});

describe('choosing a question', () => {
	it('is the choice of the first of two who tap together', async () => {
		const world = new QuestionsWorld();
		const answers = await Promise.all([world.chooses('g1a', 'q2'), world.chooses('g1b', 'q1')]);
		expect(answers).toEqual([expect.objectContaining({ ok: true }), refused('question-taken')]);
		expect(world.question()).toMatchObject({ id: 'q2', auto: false });
		expect(world.question(2)).toBeNull();
	});

	it('succeeds again for the same question, and says nothing of who chose', async () => {
		const world = new QuestionsWorld();
		await world.chooses('g1a', 'q1');
		expect(await world.chooses('g1a', 'q1')).toMatchObject({ ok: true });
		expect(world.table().guiding).toEqual({ visit: 1, rounds: { 0: { key: 'q1' } } });
	});

	it('is for members only, of a question that exists, in the round on the screen', async () => {
		const world = new QuestionsWorld();
		world.join(STUDENT);
		await expect(world.chooses(STUDENT, 'q1')).rejects.toMatchObject({ code: 'permission-denied' });
		await expect(world.chooses('g2a', 'q1')).rejects.toMatchObject({ code: 'permission-denied' });
		expect(await world.chooses('g1a', 'other')).toEqual(refused('question-used'));
		expect(await world.chooses('g1a', 'q1', 1)).toEqual(refused('not-now'));
		await world.opensPart();
		expect(world.at()).toBe('guiding.round');
		expect(await world.chooses('g1a', 'q1')).toEqual(refused('not-now'));
		world.setGame({ status: 'paused' });
		expect(await world.chooses('g1a', 'q1')).toEqual(refused('not-live'));
	});

	it('goes on while the clock stands', async () => {
		const world = new QuestionsWorld();
		await world.teacher({ action: 'stopClock' });
		expect(await world.chooses('g1a', 'q1')).toMatchObject({ ok: true });
	});

	it('offers in the next round what the group has not had', async () => {
		const world = new QuestionsWorld();
		await world.chooses('g1a', 'q1');
		await world.opensPart();
		await world.opensPart();
		expect(world.at()).toBe('guiding.ask');
		expect(await world.chooses('g1b', 'q1', 1)).toEqual(refused('question-used'));
		// Group 2 chose nothing, so it had the first one.
		expect(await world.chooses('g2a', 'q1', 1, 2)).toEqual(refused('question-used'));
		expect(await world.chooses('g1b', 'q2', 1)).toMatchObject({ ok: true });
	});

	it('starts over when the class comes back to the step', async () => {
		const world = new QuestionsWorld();
		await world.chooses('g1a', 'q1');
		await world.go('needs');
		await world.go('guiding');
		expect(world.game().guiding?.visit).toBe(2);
		expect(world.question()).toBeNull();
		expect(await world.chooses('g1b', 'q1')).toMatchObject({ ok: true });
	});
});

describe('a question of their own', () => {
	it('is on the group’s table without its writer, who only the teacher’s doc names', async () => {
		const world = new QuestionsWorld();
		expect(await world.asks('g1b', '  What about  the small ones? ')).toMatchObject({ ok: true });
		expect(world.question()).toMatchObject({ source: 'own', text: 'What about the small ones?' });
		expect(JSON.stringify(world.table().guiding)).not.toContain('g1b');
		expect(JSON.stringify(world.game())).not.toContain('small ones');
		expect(world.owns()).toEqual([
			expect.objectContaining({ uid: 'g1b', tableId: tableOf(1), round: 0, visit: 1 }),
		]);
		expect(world.owns()[0]).not.toHaveProperty('uncheckedAt');
	});

	it('gives way to a tap that came while its words were checked, and leaves nothing', async () => {
		const world = new QuestionsWorld();
		language.mockImplementation(async () => {
			await world.chooses('g1a', 'q1');

			return 'clean';
		});
		expect(await world.asks('g1b', 'Ours?')).toEqual(refused('question-taken'));
		expect(world.question()).toMatchObject({ id: 'q1' });
		expect(world.owns()).toEqual([]);
	});

	it('is refused for its words, and the teacher is told', async () => {
		const world = new QuestionsWorld();
		language.mockResolvedValue('offensive');
		expect(await world.asks('g1b', 'Bad?')).toEqual(refused('language'));
		expect(world.question()).toBeNull();
		expect(world.fake.list('classLanguageFlags')).toEqual([
			expect.objectContaining({ kind: 'question', uid: 'g1b', text: 'Bad?' }),
		]);
	});

	it('that could not be checked is taken and marked', async () => {
		const world = new QuestionsWorld();
		language.mockRejectedValue(new Error('down'));
		expect(await world.asks('g1b', 'Ours?')).toMatchObject({ ok: true });
		expect(world.owns()[0].uncheckedAt).toBe(T0);
	});

	it('is not taken when the teacher does not allow it, or when there is none', async () => {
		const world = new QuestionsWorld({ allowOwnQuestions: false });
		expect(await world.asks('g1b', 'Ours?')).toEqual(refused('own-questions-off'));
		expect(await world.asks('g1b', ' ')).toEqual(refused('empty'));
		expect(await world.asks('g1b', 'x'.repeat(201))).toEqual(refused('too-long'));
		expect(language).not.toHaveBeenCalled();
	});
});

describe('the teacher hides a question', () => {
	it('while groups choose: the group chooses again', async () => {
		const world = new QuestionsWorld();
		await world.asks('g1b', 'Ours?');
		const id = world.question()?.id ?? '';
		expect(await world.hides('another')).toEqual(refused('not-now'));
		expect(await world.hides(id)).toMatchObject({ ok: true });
		expect(world.question()).toBeNull();
		expect(JSON.stringify(world.table())).not.toContain('Ours?');
		expect(world.owns()[0].hiddenAt).toBe(T0);
		expect(await world.chooses('g1a', 'q2')).toMatchObject({ ok: true });
	});

	it('while they talk: the group has another at once', async () => {
		const world = new QuestionsWorld();
		await world.asks('g1b', 'Ours?');
		await world.opensPart();
		await world.hides(world.question()?.id ?? '');
		expect(world.question()).toMatchObject({ id: 'q1', auto: true });
		expect(await world.hides('q1')).toEqual(refused('not-now'));
	});
});

describe('the step in the game', () => {
	it('after the pick it stops the picks, and needs the class’s needs', async () => {
		const world = new QuestionsWorld({ questionsPlace: 'beforeProposal' });
		expect(world.game().needsState).toBe('frozen');
		world.setGame({ needs: [], stepIndex: 0 });
		expect(await world.go('guiding')).toEqual(refused('no-class-needs'));
	});

	it('before the needs it leaves them alone, and needs only groups', async () => {
		const world = new QuestionsWorld();
		expect(world.game().needsState).toBe('open');
		world.setGame({ needs: [], stepIndex: 0 });
		expect(await world.go('guiding')).toMatchObject({ ok: true });
		world.setGame({ groups: [], stepIndex: 0 });
		expect(await world.go('guiding')).toEqual(refused('no-groups'));
	});

	it('keeps the question of a group that a student joins', async () => {
		const world = new QuestionsWorld();
		await world.chooses('g1a', 'q1');
		await world.teacher({ action: 'moveStudent', uid: 'g2a', toTableId: tableOf(1) });
		expect(world.table().memberUids).toContain('g2a');
		expect(world.question()).toMatchObject({ id: 'q1' });
	});

	it('is in no game without rounds', () => {
		const game = newGame(MAIN, NEEDS_SNAPSHOT, T0);
		expect(game).not.toHaveProperty('guiding');
		expect(game?.plan.steps).toHaveLength(9);
	});

	it('leaves no question behind when the game is deleted', async () => {
		const world = new QuestionsWorld();
		await world.asks('g1b', 'Ours?');
		await deleteNeedsGame(world.firestore, MAIN);
		expect(world.owns()).toEqual([]);
	});
});
