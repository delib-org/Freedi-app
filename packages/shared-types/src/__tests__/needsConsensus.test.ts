import { calcAgreement } from '../utils/consensusCalculation';
import { CONSENSUS_OUTCOME, consensusResults, tallyRatings } from '../models/classroom/needs';
import type { ConsensusInput, RatedGroupProposal, StudentRatings } from '../models/classroom/needs';

const RULES = { minRatings: 3, minRatingsShare: 0.2, goalScore: 0.3, closeScore: 0.1 };

const proposal = (n: number, groupSize = 2): RatedGroupProposal => ({
	key: `k${n}`,
	tableId: `t${n}`,
	groupSize,
});

/** `faces[i]` is what student i gave; a student of no group that has a proposal. */
const raters = (key: string, faces: readonly number[]): StudentRatings[] =>
	faces.map((face, i) => ({ uid: `${key}-s${i}`, tableId: 'tX', ratings: { [key]: face } }));

/** Students who each rated several proposals: `byKey[key][i]` is student i's face. */
function classOf(byKey: Record<string, readonly number[]>): StudentRatings[] {
	const size = Math.max(...Object.values(byKey).map((faces) => faces.length));

	return Array.from({ length: size }, (_, i) => ({
		uid: `s${i}`,
		tableId: 'tX',
		ratings: Object.fromEntries(
			Object.entries(byKey)
				.filter(([, faces]) => faces[i] !== undefined)
				.map(([key, faces]) => [key, faces[i]]),
		),
	}));
}

describe('adding up the faces of one proposal', () => {
	it('gives the sum, the sum of squares, n and the split of the five faces', () => {
		const tally = tallyRatings(proposal(1), raters('k1', [1, 1, 0.5, 0, -0.5, -1, -1]));
		expect(tally).toEqual({ sum: 0, sumSquares: 4.5, n: 7, faces: [2, 1, 1, 1, 2] });
	});

	it('leaves out a face of the group that wrote it, also when the student moved there later', () => {
		const students: StudentRatings[] = [
			...raters('k1', [1, 1]),
			{ uid: 'moved', tableId: 't1', ratings: { k1: 1 } },
		];
		expect(tallyRatings(proposal(1), students).n).toBe(2);
	});

	it('leaves out a face for a text that was replaced, and a value that is not a face', () => {
		const students: StudentRatings[] = [
			{ uid: 'a', tableId: 'tX', ratings: { 'k1-old': 1 } },
			{ uid: 'b', tableId: 'tX', ratings: { k1: 0.3 } },
			{ uid: 'c', tableId: 'tX', ratings: { k1: 0.5 } },
		];
		expect(tallyRatings(proposal(1), students)).toMatchObject({ sum: 0.5, n: 1 });
	});
});

describe('the consensus score', () => {
	it('is calcAgreement of the sums, with N = the class without the group that wrote it', () => {
		const faces = [1, 1, 0.5, 0.5, 0.5, 0, 1, -0.5, 1, 0.5];
		const result = consensusResults({
			proposals: [proposal(1, 2)],
			students: raters('k1', faces),
			studentCount: 30,
			rules: RULES,
		});
		const sum = faces.reduce((a, b) => a + b, 0);
		const sumSquares = faces.reduce((a, b) => a + b * b, 0);
		expect(result.proposals[0]).toEqual({
			tableId: 't1',
			ranked: true,
			score: calcAgreement(sum, sumSquares, 10, 28),
			n: 10,
			N: 28,
			faces: [0, 1, 1, 4, 4],
		});
	});

	it('is the plain average when everyone who could rate did', () => {
		const result = consensusResults({
			proposals: [proposal(1, 2)],
			students: raters('k1', [1, 0.5, 0.5, 1]),
			studentCount: 6,
			rules: RULES,
		});
		expect(result.proposals[0].score).toBeCloseTo(0.75, 10);
		expect(result.proposals[0]).toMatchObject({ n: 4, N: 4 });
	});

	it('is lower for the same faces when fewer of the class gave them', () => {
		const score = (studentCount: number): number =>
			consensusResults({
				proposals: [proposal(1)],
				students: raters('k1', [1, 1, 0.5, 1, 0.5, 1, 1]),
				studentCount,
				rules: RULES,
			}).proposals[0].score ?? Number.NaN;
		expect(score(31)).toBeLessThan(score(12));
	});

	it('never takes N below the students who did rate', () => {
		const result = consensusResults({
			proposals: [proposal(1, 2)],
			students: raters('k1', [1, 1, 1, 1, 1]),
			studentCount: 4,
			rules: RULES,
		});
		expect(result.proposals[0]).toMatchObject({ n: 5, N: 5 });
	});
});

describe('enough ratings', () => {
	it('a proposal under the line has no score and comes last', () => {
		const result = consensusResults({
			proposals: [proposal(1), proposal(2)],
			students: [...raters('k1', [1, 1, 1, 1, 1]), ...raters('k2', [1, 1, 1, 1, 1, 1])],
			studentCount: 30,
			rules: RULES,
		});
		expect(result.minRatings).toBe(6);
		expect(result.proposals.map(({ tableId, ranked }) => [tableId, ranked])).toEqual([
			['t2', true],
			['t1', false],
		]);
		expect(result.proposals[1].score).toBeUndefined();
		expect(result.proposals[1]).toMatchObject({ n: 5, faces: [0, 0, 0, 0, 5] });
	});

	it('no proposal with enough ratings: nothing is ranked, no winner, the goal is not reached', () => {
		const result = consensusResults({
			proposals: [proposal(1), proposal(2)],
			students: raters('k1', [1, 1]),
			studentCount: 30,
			rules: RULES,
		});
		expect(result).toMatchObject({
			outcome: CONSENSUS_OUTCOME.unranked,
			winnerIds: [],
			leadingIds: [],
			goal: { score: 0.3, best: null, reached: false },
		});
	});

	it('no proposals at all is the same', () => {
		expect(
			consensusResults({ proposals: [], students: [], studentCount: 30, rules: RULES }),
		).toMatchObject({ outcome: CONSENSUS_OUTCOME.unranked, proposals: [] });
	});
});

describe('winner, leading proposals, or no agreement', () => {
	/** Ten faces: `others` of them are `other`, the rest `face`. */
	const ten = (face: number, other: number, others = 0): number[] => [
		...Array.from({ length: 10 - others }, () => face),
		...Array.from({ length: others }, () => other),
	];
	const result = (
		byKey: Record<string, readonly number[]>,
		rules: ConsensusInput['rules'] = RULES,
	) =>
		consensusResults({
			proposals: Object.keys(byKey).map((key) => proposal(Number(key.slice(1)))),
			students: classOf(byKey),
			studentCount: 12,
			rules,
		});

	it('one proposal clearly ahead wins', () => {
		const outcome = result({ k1: ten(1, 0.5, 1), k2: ten(0.5, 0, 5), k3: ten(-1, 0, 2) });
		expect(outcome.outcome).toBe(CONSENSUS_OUTCOME.winner);
		expect(outcome.winnerIds).toEqual(['t1']);
		expect(outcome.leadingIds).toEqual([]);
		expect(outcome.proposals.map(({ tableId }) => tableId)).toEqual(['t1', 't2', 't3']);
		expect(outcome.goal.reached).toBe(true);
	});

	it('a first that is not clearly ahead is one of the leading proposals, as equals', () => {
		const outcome = result({ k1: ten(1, 0.5, 2), k2: ten(1, 0.5, 3), k3: ten(-0.5, 0, 2) });
		const [first, second] = outcome.proposals;
		expect((first.score ?? 0) - (second.score ?? 0)).toBeLessThanOrEqual(0.1);
		expect(outcome.outcome).toBe(CONSENSUS_OUTCOME.leading);
		expect(outcome.winnerIds).toEqual([]);
		expect(outcome.leadingIds).toEqual(['t1', 't2']);
	});

	it('takes every proposal within the threshold of the first, and no further', () => {
		const faces = { k1: ten(1, 0.5, 0), k2: ten(1, 0.5, 1), k3: ten(1, 0.5, 2), k4: ten(1, 0, 6) };
		expect(result(faces, { ...RULES, closeScore: 0.2 }).leadingIds).toEqual(['t1', 't2', 't3']);
		expect(result(faces, { ...RULES, closeScore: 0.01 }).winnerIds).toEqual(['t1']);
	});

	it('equal scores never make a winner', () => {
		const outcome = result({ k1: ten(1, 0, 0), k2: ten(1, 0, 0) });
		expect(outcome.outcome).toBe(CONSENSUS_OUTCOME.leading);
		expect(outcome.leadingIds).toEqual(['t1', 't2']);
	});

	it('the best score at zero or below: the class does not agree yet, nothing leads', () => {
		const outcome = result({ k1: ten(0, -0.5, 3), k2: ten(-1, 0, 2) });
		expect(outcome).toMatchObject({
			outcome: CONSENSUS_OUTCOME.none,
			winnerIds: [],
			leadingIds: [],
		});
		expect(outcome.goal.reached).toBe(false);
		expect(outcome.goal.best).toBeLessThanOrEqual(0);
	});

	it('a proposal the class does not agree on is not "leading" next to a weak first', () => {
		const outcome = result({ k1: ten(0.5, 0, 6), k2: ten(0, -0.5, 1) });
		expect(outcome.proposals[0].score).toBeGreaterThan(0);
		expect(outcome.proposals[1].score).toBeLessThanOrEqual(0);
		expect(outcome.winnerIds).toEqual(['t1']);
	});

	it('the only ranked proposal wins when the class agrees on it', () => {
		expect(result({ k1: ten(1, 0.5, 2) }).winnerIds).toEqual(['t1']);
	});

	it('the class goal reads the best score against the goal score', () => {
		const faces = { k1: ten(0.5, 0, 3) };
		const { best } = result(faces).goal;
		expect(best).toBeGreaterThan(0);
		expect(result(faces, { ...RULES, goalScore: (best ?? 0) - 0.01 }).goal.reached).toBe(true);
		expect(result(faces, { ...RULES, goalScore: (best ?? 0) + 0.01 }).goal.reached).toBe(false);
	});

	it('uses the defaults when a plan carries no numbers', () => {
		const outcome = result({ k1: ten(1, 0.5, 1) }, {});
		expect(outcome.goal.score).toBe(0.3);
		expect(outcome.minRatings).toBe(3);
	});
});
