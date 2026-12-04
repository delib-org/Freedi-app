import {
	computeOpposedEvaluators,
	OPPOSED_EVALUATION_THRESHOLD,
	OPPOSED_PAIRS_CAP,
} from '../opposedEvaluators';

const ev = (evaluatorId: string, statementId: string, evaluation: number) => ({
	evaluatorId,
	statementId,
	evaluation,
});

describe('computeOpposedEvaluators', () => {
	it('counts the opposed evaluator, ignoring a consistent one and a single-vote one', () => {
		const result = computeOpposedEvaluators(
			[
				ev('u1', 'm1', 1),
				ev('u1', 'm2', -1), // opposed
				ev('u2', 'm1', 1),
				ev('u2', 'm2', 0.8), // consistent
				ev('u3', 'm1', -1), // single member vote
			],
			['m1', 'm2'],
		);

		expect(result.count).toBe(1);
		expect(result.evaluatorsWithTwoOrMoreMemberVotes).toBe(2);
		expect(result.pairs).toEqual([{ a: 'm1', b: 'm2', count: 1 }]);
	});

	it('uses strict thresholds at T = 0.5', () => {
		expect(OPPOSED_EVALUATION_THRESHOLD).toBe(0.5);
		const result = computeOpposedEvaluators(
			[ev('u1', 'm1', 0.5), ev('u1', 'm2', -0.5)],
			['m1', 'm2'],
		);

		expect(result.count).toBe(0);
		expect(result.evaluatorsWithTwoOrMoreMemberVotes).toBe(1);
	});

	it('ignores evaluations on statements that are not members', () => {
		const result = computeOpposedEvaluators(
			[ev('u1', 'm1', 1), ev('u1', 'cluster', -1)],
			['m1', 'm2'],
		);

		expect(result.count).toBe(0);
		expect(result.evaluatorsWithTwoOrMoreMemberVotes).toBe(0);
	});

	it('stores no user ids and caps the pairs at the ten most frequent', () => {
		const memberIds = Array.from({ length: 13 }, (_, i) => `m${String(i).padStart(2, '0')}`);
		const evaluations = [];
		// Evaluator k supports m00 and opposes member k+1, so pair counts are all 1,
		// except m00-m01 which two evaluators share.
		for (let k = 1; k < 13; k++) {
			evaluations.push(ev(`u${k}`, 'm00', 1), ev(`u${k}`, memberIds[k], -1));
		}
		evaluations.push(ev('extra', 'm00', 1), ev('extra', 'm01', -1));

		const result = computeOpposedEvaluators(evaluations, memberIds);

		expect(result.pairs).toHaveLength(OPPOSED_PAIRS_CAP);
		expect(result.pairs[0]).toEqual({ a: 'm00', b: 'm01', count: 2 });
		expect(JSON.stringify(result)).not.toMatch(/u\d|extra/);
	});
});
