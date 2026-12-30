import { describe, expect, it } from 'vitest';
import { buildPlan, defaultNeedsSteps, needsRulesOf } from '@freedi/shared-types';
import { needsSnapshot, resetStepLengths, setNeedsRules, setStep } from '../needsSnapshotEdit';
import { emptySnapshot } from '../gameSnapshotEdit';

describe('needsSnapshot', () => {
	it('names the kind and carries the suggested rules and the nine step rows', () => {
		const snapshot = needsSnapshot('he');

		expect(snapshot.settings).toMatchObject({
			classGameKind: 'needs',
			tableSize: 3,
			speakSeconds: 60,
			proposalMaxWords: 45,
			penSeconds: 90,
			goalShare: 0.8,
		});
		expect(snapshot.steps).toEqual(defaultNeedsSteps());
		expect(snapshot.defaultLanguage).toBe('he');
		expect(snapshot.questions).toEqual([]);
	});

	it('builds a plan with nine steps', () => {
		expect(buildPlan(needsSnapshot())?.steps).toHaveLength(9);
	});

	it("leaves today's game alone: no kind, no steps", () => {
		const classic = emptySnapshot('he');

		expect(classic.settings.classGameKind).toBeUndefined();
		expect(classic.steps).toBeUndefined();
	});
});

describe('setNeedsRules', () => {
	it('stores a group size and speaking time', () => {
		const next = setNeedsRules(needsSnapshot(), { tableSize: 4, speakSeconds: 90 });

		expect(needsRulesOf(next.settings)).toMatchObject({ tableSize: 4, speakSeconds: 90 });
	});

	it('brings a word limit and a goal inside their bounds', () => {
		const next = setNeedsRules(needsSnapshot(), { proposalMaxWords: 9999, goalShare: 7 });

		expect(next.settings.proposalMaxWords).toBe(200);
		expect(next.settings.goalShare).toBe(1);
	});

	it('keeps a pen time, and "no limit"', () => {
		expect(setNeedsRules(needsSnapshot(), { penSeconds: 120 }).settings.penSeconds).toBe(120);
		expect(setNeedsRules(needsSnapshot(), { penSeconds: 0 }).settings.penSeconds).toBe(0);
	});

	it('keeps how many students the game is planned for, up to a sane number', () => {
		expect(setNeedsRules(needsSnapshot(), { classSize: 28 }).settings.classSize).toBe(28);
		expect(setNeedsRules(needsSnapshot(), { classSize: 5000 }).settings.classSize).toBe(500);
	});

	it('does not touch the input', () => {
		const before = needsSnapshot();
		setNeedsRules(before, { tableSize: 5 });

		expect(before.settings.tableSize).toBe(3);
	});
});

describe('setStep', () => {
	it('changes one row and no other', () => {
		const next = setStep(needsSnapshot(), 'side', { seconds: 150 });
		const rows = Object.fromEntries((next.steps ?? []).map((s) => [s.key, s.seconds]));

		expect(rows.side).toBe(150);
		expect(rows.opening).toBe(240);
	});

	it('writes the default rows first when none are saved yet', () => {
		const bare = { ...needsSnapshot(), steps: undefined };
		const next = setStep(bare, 'results', { seconds: 200 });

		expect(next.steps).toHaveLength(9);
	});

	it('sets and clears a note', () => {
		const noted = setStep(needsSnapshot(), 'tables', { teacherNote: 'מסדרים כיסאות' });
		const cleared = setStep(noted, 'tables', { teacherNote: '  ' });

		expect(noted.steps?.find((s) => s.key === 'tables')?.teacherNote).toBe('מסדרים כיסאות');
		expect(cleared.steps?.find((s) => s.key === 'tables')?.teacherNote).toBeUndefined();
	});

	it('ignores a key that is not a step', () => {
		expect(setStep(needsSnapshot(), 'nope', { seconds: 5 }).steps).toEqual(needsSnapshot().steps);
	});
});

describe('the three times of the rating', () => {
	it('changes one time, keeps the others, and makes the row as long as the three', () => {
		const next = setStep(needsSnapshot(), 'rate', { rateAgainSeconds: 240 });

		expect(next.steps?.find((row) => row.key === 'rate')).toEqual({
			key: 'rate',
			seconds: 510,
			rateSeconds: 150,
			improveSeconds: 120,
			rateAgainSeconds: 240,
		});
	});

	it('turns a plan saved before the rating into one that rates, and keeps its length', () => {
		const old = {
			...needsSnapshot(),
			steps: defaultNeedsSteps().map((row) => {
				if (row.key === 'rate') return { key: 'compare', seconds: 300 };
				if (row.key === 'groupProposal') return { ...row, writeSeconds: 480 };

				return row.key === 'results' ? { ...row, seconds: 300 } : row;
			}),
		};
		const before = buildPlan(old);
		const next = setStep(old, 'rate', { rateSeconds: 150 });
		const rows = Object.fromEntries((next.steps ?? []).map((row) => [row.key, row]));

		expect(rows.compare).toBeUndefined();
		expect(rows.rate).toMatchObject({ seconds: 420, rateSeconds: 150 });
		expect(rows.groupProposal.writeSeconds).toBe(330);
		expect(rows.results.seconds).toBe(270);
		expect(buildPlan(next)).toEqual(before);
	});

	it('keeps a writing time the teacher typed herself in such a plan', () => {
		const old = {
			...needsSnapshot(),
			steps: defaultNeedsSteps().map((row) => {
				if (row.key === 'rate') return { key: 'compare', seconds: 300 };

				return row.key === 'groupProposal' ? { ...row, writeSeconds: 420 } : row;
			}),
		};
		const next = setStep(old, 'rate', { improveSeconds: 90 });

		expect(next.steps?.find((row) => row.key === 'groupProposal')?.writeSeconds).toBe(420);
	});

	it('carries the note of the comparison to the rating', () => {
		const old = {
			...needsSnapshot(),
			steps: defaultNeedsSteps().map((row) =>
				row.key === 'rate' ? { key: 'compare', seconds: 300, teacherNote: 'slowly' } : row,
			),
		};
		const next = setStep(old, 'rate', { rateSeconds: 120 });

		expect(next.steps?.find((row) => row.key === 'rate')?.teacherNote).toBe('slowly');
	});

	it('a note on a plan saved before the rating changes no row but its own', () => {
		const old = {
			...needsSnapshot(),
			steps: defaultNeedsSteps().map((row) =>
				row.key === 'rate' ? { key: 'compare', seconds: 300 } : row,
			),
		};

		expect(
			setStep(old, 'opening', { teacherNote: 'hello' }).steps?.map((row) => row.key),
		).toContain('compare');
	});
});

describe('resetStepLengths', () => {
	it('puts the suggested lengths back and keeps the notes', () => {
		const changed = setStep(
			setStep(needsSnapshot(), 'opening', { seconds: 600, teacherNote: 'סרטון קצר' }),
			'needs',
			{ writeSeconds: 200 },
		);
		const back = resetStepLengths(changed);

		expect(back.steps?.find((s) => s.key === 'opening')).toMatchObject({
			seconds: 240,
			teacherNote: 'סרטון קצר',
		});
		expect(back.steps?.find((s) => s.key === 'needs')?.writeSeconds).toBe(90);
	});
});

describe('the investigation questions', () => {
	it('keep their rounds inside 0 to 3, and their place', () => {
		const many = setNeedsRules(needsSnapshot(), {
			questionRounds: 9,
			questionsPlace: 'beforeProposal',
		});

		expect(many.settings).toMatchObject({ questionRounds: 3, questionsPlace: 'beforeProposal' });
		expect(setNeedsRules(many, { questionRounds: -1 }).settings.questionRounds).toBe(0);
	});

	it('lose no question and no time when the rounds go back to none', () => {
		const withQuestion = {
			...setNeedsRules(needsSnapshot(), { questionRounds: 1 }),
			questions: [{ key: 'q1', text: 'Who decides?', order: 0, classRole: 'guiding' as const }],
		};
		const timed = setStep(withQuestion, 'guiding', { seconds: 90 });
		const off = setNeedsRules(timed, { questionRounds: 0 });

		expect(off.questions).toEqual(withQuestion.questions);
		expect(off.steps).toEqual(timed.steps);
	});

	it('get a row of their own at the first change, and keep its note at a reset', () => {
		const next = setStep(needsSnapshot(), 'guiding', { seconds: 90, teacherNote: 'קצר' });

		expect(next.steps).toHaveLength(10);
		expect(next.steps?.[9]).toEqual({ key: 'guiding', seconds: 90, teacherNote: 'קצר' });
		expect(resetStepLengths(next).steps?.[9]).toEqual({
			key: 'guiding',
			seconds: 60,
			teacherNote: 'קצר',
		});
	});
});
