import { buildActivityOverTime, buildEvaluationPeriods, type CastVote } from '../timeline';

const HOUR = 60 * 60 * 1000;
const START = Date.parse('2026-12-09T19:00:00Z');

/** One vote by `uid`, `hours` after the start. */
function vote(uid: string, hours: number): CastVote {
	return { evaluatorId: uid, statementId: 'a', castAt: START + hours * HOUR };
}

describe('buildEvaluationPeriods', () => {
	it('keeps an hour with k voters on its own', () => {
		const votes = [vote('u1', 0), vote('u2', 0.5), vote('u3', 0.9)];

		expect(
			buildEvaluationPeriods(
				[...votes, ...votes.map((v) => ({ ...v, castAt: v.castAt + 2 * HOUR }))],
				3,
			),
		).toEqual([
			{ from: '2026-12-09T19:00:00.000Z', to: '2026-12-09T20:00:00.000Z', evaluations: 3 },
			{ from: '2026-12-09T21:00:00.000Z', to: '2026-12-09T22:00:00.000Z', evaluations: 3 },
		]);
	});

	it('joins quiet hours until k different people voted, not k votes', () => {
		const votes = [vote('u1', 0), vote('u1', 1), vote('u1', 2), vote('u2', 3), vote('u3', 5)];

		expect(buildEvaluationPeriods(votes, 3)).toEqual([
			{ from: '2026-12-09T19:00:00.000Z', to: '2026-12-10T01:00:00.000Z', evaluations: 5 },
		]);
	});

	it('joins a thin tail to the last period, so counts add up', () => {
		const votes = [vote('u1', 0), vote('u2', 0), vote('u3', 0), vote('u4', 7)];
		const periods = buildEvaluationPeriods(votes, 3);

		expect(periods).toHaveLength(1);
		expect(periods[0].evaluations).toBe(4);
		expect(periods[0].to).toBe('2026-12-10T03:00:00.000Z');
	});

	it('shows no period when fewer than k people voted', () => {
		expect(buildEvaluationPeriods([vote('u1', 0), vote('u2', 1)], 3)).toEqual([]);
	});
});

describe('buildActivityOverTime', () => {
	it('is empty, not withheld, without votes', () => {
		expect(buildActivityOverTime({ votes: [], k: 3 })).toEqual({
			totalEvaluations: 0,
			evaluationPeriods: [],
			periodsWithheld: false,
		});
	});

	it('puts the split moment itself on the after side', () => {
		const { split } = buildActivityOverTime({
			votes: [vote('u1', 0.99), vote('u2', 1)],
			k: 3,
			splitAt: START + HOUR,
		});

		expect(split).toMatchObject({ evaluationsBefore: 1, evaluationsAfter: 1 });
	});
});
