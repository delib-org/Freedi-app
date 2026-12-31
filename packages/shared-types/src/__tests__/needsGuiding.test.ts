// The package's setup mocks valibot; these tests need the real schema checks.
jest.unmock('valibot');

import { createHash } from 'node:crypto';
import { parse, safeParse } from 'valibot';
import {
	ClassNeedsGameSchema,
	NEEDS_STATE,
	buildNeedsPlan,
	freeQuestionsOf,
	groupQuestionOf,
	guidingQuestionsOf,
	guidingRoundOf,
	idleClock,
	isQuestionHidden,
	planReadiness,
	planTotalSeconds,
	questionRoundsOf,
	questionsPlaceOf,
} from '../models/classroom/needs';
import type { ClassNeedsGame, GroupChoice } from '../models/classroom/needs';
import { checkSnapshot } from '../models/classroom/classGameSnapshot';
import type { ClassGameSnapshot } from '../models/classroom/classPlanModel';
import { ClassLanguageFlagSchema, ClassTableSchema } from '../models/classroom/classroomModel';
import type { ClassTable } from '../models/classroom/classroomModel';

const snapshot = (
	settings: ClassGameSnapshot['settings'] = {},
	texts: string[] = ['One?', 'Two?', 'Three?'],
): ClassGameSnapshot => ({
	questions: [
		{ key: 'main', text: 'What to do?', order: 0, classRole: 'challenge' },
		...texts.map((text, i) => ({ key: `q${i + 1}`, text, order: i + 1 })),
	],
	paragraphs: [],
	introVideos: [{ id: 'v', title: 'v', url: 'https://example.com/v' }],
	sideClaims: { a: 'a', b: 'b' },
	settings: { classGameKind: 'needs', sideQuestion: 'Which?', ...settings },
});

const keysOf = (settings: ClassGameSnapshot['settings']): string[] =>
	buildNeedsPlan(snapshot(settings)).steps.map(({ key }) => key);

/** At part `partIndex` of the step, with what the group chose so far. */
function at(partIndex: number, settings: ClassGameSnapshot['settings'] = { questionRounds: 3 }) {
	const plan = buildNeedsPlan(snapshot(settings));
	const game = {
		plan,
		stepIndex: plan.steps.findIndex(({ key }) => key === 'guiding'),
		partIndex,
		question: 'What to do?',
		guiding: { questions: guidingQuestionsOf(snapshot(settings)), allowOwn: true, visit: 2 },
	};
	const table = (rounds: Record<string, GroupChoice>, visit = 2): Pick<ClassTable, 'guiding'> => ({
		guiding: { visit, rounds },
	});

	return { game, table };
}

describe('the plan with investigation questions', () => {
	// The hash is of the plan with the explanation and the teacher's check (2026-12-30); before them: 2f9dcffc….
	it('is byte for byte the plan without questions when there are no rounds', () => {
		const today = JSON.stringify(buildNeedsPlan(snapshot()));
		expect(createHash('sha256').update(today).digest('hex')).toBe(
			'd87978b41a952e47e6807600125ee630eef368ae06a5980b8bdaec8bac03e6dc',
		);
		for (const settings of [
			{ questionRounds: 0 },
			{ questionRounds: Number.NaN },
			{ questionRounds: -2, questionsPlace: 'beforeProposal' },
			{ questionsPlace: 'beforeProposal', allowOwnQuestions: false },
		]) {
			expect(JSON.stringify(buildNeedsPlan(snapshot(settings)))).toBe(today);
		}
	});

	it('comes before the needs, or before the proposal when the teacher asks', () => {
		expect(keysOf({ questionRounds: 1 }).slice(3, 6)).toEqual(['tables', 'guiding', 'needs']);
		expect(keysOf({ questionRounds: 1, questionsPlace: 'other' })[4]).toBe('guiding');
		expect(keysOf({ questionRounds: 2, questionsPlace: 'beforeProposal' }).slice(5, 8)).toEqual([
			'needsPick',
			'guiding',
			'groupProposal',
		]);
	});

	it('has a time to choose and a round for each of its rounds', () => {
		const withTime = {
			...snapshot({ questionRounds: 2 }),
			steps: [{ key: 'guiding', seconds: 45 }],
		};
		const plan = buildNeedsPlan(withTime);
		expect(plan.steps[4].parts).toEqual([
			{ key: 'ask', seconds: 45 },
			{ key: 'round', seconds: 190 },
			{ key: 'ask', seconds: 45 },
			{ key: 'round', seconds: 190 },
		]);
		expect(
			planTotalSeconds(buildNeedsPlan(snapshot({ questionRounds: 1 }))) -
				planTotalSeconds(buildNeedsPlan(snapshot())),
		).toBe(250);
	});

	it('reads the settings safely', () => {
		expect([undefined, 9, 1.6, -1].map((n) => questionRoundsOf({ questionRounds: n }))).toEqual([
			0, 3, 2, 0,
		]);
		expect(questionsPlaceOf({})).toBe('beforeNeeds');
	});

	it('keeps the settings through a check of the snapshot', () => {
		const checked = checkSnapshot(
			snapshot({ questionRounds: 2, questionsPlace: 'beforeProposal', allowOwnQuestions: false }),
		);
		expect(checked.ok && checked.snapshot.settings).toMatchObject({
			questionRounds: 2,
			questionsPlace: 'beforeProposal',
			allowOwnQuestions: false,
		});
	});
});

describe('what may still be missing', () => {
	const gaps = (settings: ClassGameSnapshot['settings'], texts?: string[]) =>
		planReadiness({ title: 'Plan', snapshot: snapshot(settings, texts) }).gaps;

	it.each([
		[0, false, 0, []],
		[3, true, 0, []],
		[1, false, 0, ['guidingQuestions']],
		[3, false, 2, ['guidingQuestions']],
		[2, false, 2, []],
	])('%i rounds, own %s, %i questions', (questionRounds, allowOwnQuestions, count, expected) => {
		const texts = ['One?', 'Two?', 'Three?'].slice(0, count);
		expect(gaps({ questionRounds, allowOwnQuestions }, texts)).toEqual(expected);
	});

	it('counts neither an empty question nor the question to solve', () => {
		expect(gaps({ questionRounds: 1, allowOwnQuestions: false }, ['  '])).toEqual([
			'guidingQuestions',
		]);
	});
});

describe('the question of a group', () => {
	it('knows the round from the place in the step', () => {
		expect([0, 1, 2, 5].map((partIndex) => guidingRoundOf(at(partIndex).game))).toEqual([
			{ round: 0, max: 3, choosing: true },
			{ round: 0, max: 3, choosing: false },
			{ round: 1, max: 3, choosing: true },
			{ round: 2, max: 3, choosing: false },
		]);
		expect(guidingRoundOf({ ...at(0).game, stepIndex: 0 })).toBeNull();
	});

	it('is what was chosen, and nothing before', () => {
		const { game, table } = at(0);
		expect(groupQuestionOf(game, table({}))).toBeNull();
		expect(groupQuestionOf(game, undefined)).toBeNull();
		expect(groupQuestionOf(game, table({ 0: { key: 'q2' } }))).toEqual({
			source: 'teacher',
			text: 'Two?',
			id: 'q2',
			auto: false,
		});
		expect(groupQuestionOf(game, table({ 0: { own: { id: 'o1', text: 'Ours?' } } }))).toEqual({
			source: 'own',
			text: 'Ours?',
			id: 'o1',
			auto: false,
		});
	});

	it('when nobody chose is the first the group has not had, then the question to solve', () => {
		const { table } = at(0);
		const said = (partIndex: number, rounds: Record<string, GroupChoice>) =>
			groupQuestionOf(at(partIndex).game, table(rounds));
		expect(said(1, {})).toMatchObject({ id: 'q1', auto: true });
		// q2 was chosen, then q1 came by itself: q3 is left.
		expect(said(5, { 0: { key: 'q2' } })).toMatchObject({ id: 'q3', auto: true });
		const alone = at(1);
		alone.game.guiding.questions = [];
		expect(groupQuestionOf(alone.game, undefined)).toEqual({
			source: 'main',
			text: 'What to do?',
			auto: true,
		});
	});

	it('leaves out what the group had, also what came by itself', () => {
		const { game, table } = at(4);
		const free = (rounds: Record<string, GroupChoice>, visit?: number) =>
			freeQuestionsOf(game, table(rounds, visit)).map(({ key }) => key);
		expect(free({ 0: { key: 'q2' }, 1: { own: { id: 'o', text: 'x' } } })).toEqual(['q1', 'q3']);
		expect(free({ 0: { key: 'q2' } })).toEqual(['q3']);
		// Another visit of the class: every question is free, the rounds it passed came by themselves.
		expect(free({ 0: { key: 'q3' } }, 1)).toEqual(['q3']);
	});

	it('that was hidden is chosen again, or replaced once the group talks', () => {
		const hidden = { 0: { hiddenAt: 5 } };
		const choosing = at(0);
		expect(groupQuestionOf(choosing.game, choosing.table(hidden))).toBeNull();
		expect(isQuestionHidden(choosing.game, choosing.table(hidden))).toBe(true);
		const talking = at(1);
		expect(groupQuestionOf(talking.game, talking.table(hidden))).toMatchObject({ id: 'q1' });
		expect(isQuestionHidden(talking.game, talking.table({ 0: { key: 'q1' } }))).toBe(false);
	});
});

describe('what is stored', () => {
	const game: ClassNeedsGame = {
		mainId: 'm',
		kind: 'needs',
		plan: buildNeedsPlan(snapshot()),
		question: 'q',
		stepIndex: 0,
		partIndex: 0,
		seq: 0,
		clock: idleClock(),
		status: 'live',
		groups: [],
		needs: [],
		needsState: NEEDS_STATE.none,
		needsVersion: 0,
		startedAt: 1,
		updatedAt: 1,
	};

	it('parses games and tables with the step and without it', () => {
		expect(parse(ClassNeedsGameSchema, game)).toEqual(game);
		const guiding = { questions: [{ key: 'q1', text: 'One?' }], allowOwn: true, visit: 1 };
		expect(parse(ClassNeedsGameSchema, { ...game, guiding }).guiding).toEqual(guiding);
		const table = {
			tableId: 'm--1',
			mainId: 'm',
			n: 1,
			memberUids: [],
			noDeviceMembers: [],
			step: 'pick',
			askerUid: null,
			turn: 1,
			writingMode: 'each',
			writingLocked: false,
			spokenUids: [],
			usedQuestionIds: [],
			updatedAt: 1,
		};
		expect(parse(ClassTableSchema, table)).toEqual(table);
		const rounds = { 0: { key: 'q1' }, 1: { hiddenAt: 3 } };
		expect(
			parse(ClassTableSchema, { ...table, guiding: { visit: 1, rounds } }).guiding?.rounds,
		).toEqual(rounds);
	});

	it('reads a refused text of any kind, also one a newer server writes', () => {
		const flag = {
			flagId: 'f',
			mainId: 'm',
			uid: 'u',
			text: 'x',
			attempt: 1,
			createdAt: 1,
			expireAt: 2,
		};
		for (const kind of ['need', 'question', 'later']) {
			expect(safeParse(ClassLanguageFlagSchema, { ...flag, kind }).success).toBe(true);
		}
		expect(safeParse(ClassLanguageFlagSchema, { ...flag, kind: 3 }).success).toBe(false);
	});
});
