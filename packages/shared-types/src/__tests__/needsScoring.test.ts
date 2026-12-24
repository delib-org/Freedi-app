import {
	MIN_JUDGMENTS,
	PICK_POINTS,
	PRIOR_WEIGHT,
	checkProposalText,
	coverScore,
	dealComparisons,
	needPoints,
	scoreGame,
	shareOf,
	talkNeedOf,
	tallyJudgments,
} from '../models/classroom/needs';
import type {
	PointsChoice,
	ScoredComparison,
	ScoredFinal,
	ScoreGameInput,
} from '../models/classroom/needs';
import { randInt, seededRng } from './helpers/seededRng';

const V = 1;
const NOW = 777;
const pick = (...ranked: string[]): PointsChoice => ({ ranked, needsVersion: V });
const final = (tag: string, coverage: Record<string, number> = {}): ScoredFinal => ({
	key: `k${tag}`,
	tableId: `t${tag}`,
	coverage,
});
const cmp = (
	dealt: string[],
	placements: Record<string, string>,
	rows: string[] = ['n1', 'n2'],
	needsVersion: number = V,
): ScoredComparison => ({ needsVersion, rows, dealt, placements });

describe('needs scoring: need points (D9)', () => {
	const ids = ['n1', 'n2', 'n3', 'n4'];

	it('uses 2, 1.5, 1 and sums over students (worked by hand)', () => {
		// n1: 2 + 2 = 4 | n2: 1.5 + 2 = 3.5 | n3: 1 + 1.5 = 2.5 | n4: 2 (c5, after dropping the unknown id and the repeat)
		const choices = [
			pick('n1', 'n2', 'n3'),
			pick('n1', 'n3'),
			pick('n2'),
			{ ranked: ['n4', 'n4', 'n4'], needsVersion: 0 },
			pick('ghost', 'n4', 'n4'),
			pick(),
		];
		const result = needPoints(ids, choices, V);
		expect(result.points).toEqual({ n1: 4, n2: 3.5, n3: 2.5, n4: 2 });
		expect(result.total).toBe(12);
		expect(result.nobodyPicked).toBe(false);
	});

	it('pick weights are the named constant', () => {
		expect(PICK_POINTS).toEqual([2, 1.5, 1]);
	});

	it('a repeat inside one choice counts once, the places close up', () => {
		expect(needPoints(ids, [pick('n1', 'n1', 'n2')], V).points).toMatchObject({ n1: 2, n2: 1.5 });
	});

	it('a fourth pick earns nothing', () => {
		expect(needPoints(ids, [pick('n1', 'n2', 'n3', 'n4')], V).points).toMatchObject({
			n3: 1,
			n4: 0,
		});
	});

	it('fewer than three picked count with each place', () => {
		expect(needPoints(ids, [pick('n3')], V)).toMatchObject({ points: { n3: 2 }, total: 2 });
	});

	it('nobody picked: every need weighs 1', () => {
		expect(needPoints(ids, [], V)).toEqual({
			points: { n1: 1, n2: 1, n3: 1, n4: 1 },
			total: 4,
			nobodyPicked: true,
		});
		expect(needPoints(ids, [{ ranked: ['n1'], needsVersion: 9 }], V).nobodyPicked).toBe(true);
	});

	it('custom weights are used', () => {
		expect(needPoints(ids, [pick('n1', 'n2')], V, [10, 1]).points).toMatchObject({ n1: 10, n2: 1 });
	});
});

describe('needs scoring: coverage while writing (5.2)', () => {
	const need = needPoints(
		['n1', 'n2', 'n3', 'n4'],
		[pick('n1', 'n2', 'n3'), pick('n1', 'n3'), pick('n2'), pick('n4')],
		V,
	);
	// points n1 4, n2 3.5, n3 2.5, n4 2; total 12

	it('is the share of need points answered', () => {
		expect(coverScore(need, { n1: 1, n3: 1 })).toBeCloseTo(6.5 / 12, 12);
		expect(coverScore(need, { n1: 1, n2: 1, n3: 1, n4: 1 })).toBeCloseTo(1, 12);
		expect(coverScore(need, {})).toBe(0);
	});

	it('takes a degree between 0 and 1 as it is (kind B)', () => {
		expect(coverScore(need, { n1: 0.5 })).toBeCloseTo(2 / 12, 12);
	});

	it('clamps a degree, and counts a bad one as 0', () => {
		expect(coverScore(need, { n1: 5 })).toBeCloseTo(4 / 12, 12);
		expect(coverScore(need, { n1: -1, n2: Number.NaN })).toBe(0);
	});

	it('is 0 when no need has weight', () => {
		expect(coverScore({ points: {}, total: 0, nobodyPicked: false }, { n1: 1 })).toBe(0);
	});
});

describe('needs scoring: the winner, worked by hand (5.3, 5.4, 5.5)', () => {
	// Two needs of 4 points each: [n1] x2 and [n2] x2. Total 8.
	const choices = [pick('n1'), pick('n1'), pick('n2'), pick('n2')];
	const finals = [final('P', { n1: 1 }), final('Q', { n1: 1, n2: 1 }), final('R'), final('S')];
	const comparisons = [
		cmp(['kP', 'kQ', 'kR'], { n1: 'kP', n2: 'kP' }),
		cmp(['kP', 'kQ', 'kS'], { n1: 'kP', n2: 'kQ' }),
		cmp(['kQ', 'kR', 'kS'], { n1: 'kQ', n2: 'kR' }),
		cmp(['kP', 'kR', 'kS'], { n1: 'kS' }),
	];
	const input: ScoreGameInput = {
		needIds: ['n1', 'n2'],
		needsVersion: V,
		choices,
		finals,
		comparisons,
		goalShare: 0.8,
		now: NOW,
	};

	/*
	 * K = 2; every set holds 3, so each appearance is worth 1/3 of chance.
	 * need n1 (all four placed): A, W for P 3, 2 | Q 3, 1 | R 3, 0 | S 3, 1
	 *   share = (W + 2 * 1/3) / (3 + 2):  P 8/3/5 = 0.53333  Q 5/3/5 = 0.33333  R 2/3/5 = 0.13333  S 0.33333
	 * need n2 (s4 placed nothing): A, W for P 2, 1 | Q 3, 1 | R 2, 1 | S 2, 0
	 *   P (1 + 2/3)/4 = 0.41667  Q (1 + 2/3)/5 = 0.33333  R (1 + 2/3)/4 = 0.41667  S (0 + 2/3)/4 = 0.16667
	 * score = (4 * share1 + 4 * share2) / 8:  P 0.475  Q 1/3  R 0.275  S 0.25
	 */
	const game = scoreGame(input);

	it('pair counts are as counted by hand', () => {
		const pair = (key: string, need: string) => game.tally.pairs.get(key)?.get(need);
		expect(pair('kP', 'n1')).toMatchObject({ appeared: 3, won: 2 });
		expect(pair('kP', 'n1')!.chance).toBeCloseTo(1, 12);
		expect(pair('kP', 'n2')).toMatchObject({ appeared: 2, won: 1 });
		expect(pair('kP', 'n2')!.chance).toBeCloseTo(2 / 3, 12);
		expect(pair('kQ', 'n2')).toMatchObject({ appeared: 3, won: 1 });
		expect(pair('kR', 'n1')).toMatchObject({ appeared: 3, won: 0 });
		expect(pair('kS', 'n2')).toMatchObject({ appeared: 2, won: 0 });
		expect(game.tally.placements).toBe(7);
	});

	it('shares follow the formula with K = 2', () => {
		expect(PRIOR_WEIGHT).toBe(2);
		expect(shareOf(game.tally, 'kP', 'n1', 0)).toBeCloseTo(0.533333, 5);
		expect(shareOf(game.tally, 'kQ', 'n1', 0)).toBeCloseTo(1 / 3, 12);
		expect(shareOf(game.tally, 'kR', 'n1', 0)).toBeCloseTo(2 / 15, 12);
		expect(shareOf(game.tally, 'kP', 'n2', 0)).toBeCloseTo(5 / 12, 12);
		expect(shareOf(game.tally, 'kS', 'n2', 0)).toBeCloseTo(1 / 6, 12);
	});

	it('scores the proposals', () => {
		const byKey = Object.fromEntries(game.scores.map((s) => [s.key, s]));
		expect(byKey.kP.score).toBeCloseTo(0.475, 12);
		expect(byKey.kQ.score).toBeCloseTo(1 / 3, 12);
		expect(byKey.kR.score).toBeCloseTo(0.275, 12);
		expect(byKey.kS.score).toBeCloseTo(0.25, 12);
		expect([byKey.kP.won, byKey.kQ.won, byKey.kR.won, byKey.kS.won]).toEqual([3, 2, 1, 1]);
	});

	it("orders, gives the win to the students' choice and not to coverage", () => {
		// Q covers every need (cover 1) but P was chosen more often: P wins.
		expect(game.results.basis).toBe('comparison');
		expect(game.results.order.map((o) => [o.tableId, o.place])).toEqual([
			['tP', 1],
			['tQ', 2],
			['tR', 3],
			['tS', 4],
		]);
		expect(game.results.winnerIds).toEqual(['tP']);
		expect(game.results.order[0].cover).toBeCloseTo(0.5, 12);
		expect(game.results.order[1].cover).toBeCloseTo(1, 12);
	});

	it('champions: highest share among pairs judged enough; ties by wins, then by score', () => {
		expect(MIN_JUDGMENTS).toBe(2);
		// n1: P 0.5333 is highest. n2: P and R tie at 5/12 with 1 win each; P has the higher score.
		expect(game.results.champions).toEqual({ n1: ['tP'], n2: ['tP'] });
	});

	it("class goal is the best final proposal's coverage", () => {
		expect(game.results.goal.best).toBeCloseTo(1, 12);
		expect(game.results.goal.reached).toBe(true);
		expect(game.results.goal.share).toBe(0.8);
	});

	it('talk question: the need the fewest proposals answer', () => {
		// n1 is answered by P and Q; n2 by Q only.
		expect(game.results.talkNeedId).toBe('n2');
	});

	it('writes the clock it was given and the version', () => {
		expect(game.results.computedAt).toBe(NOW);
		expect(game.results.needsVersion).toBe(V);
	});

	it('goal not reached below the share; reached exactly at it', () => {
		const lower = scoreGame({
			...input,
			finals: [
				final('P', { n1: 1, n2: 0.5 }),
				...finals.slice(1).map((f) => ({ ...f, coverage: {} })),
			],
		});
		expect(lower.results.goal.best).toBeCloseTo(0.75, 12);
		expect(lower.results.goal.reached).toBe(false);
		const exact = scoreGame({
			...input,
			finals: [final('P', { n1: 1, n2: 0.6 }), ...finals.slice(1)],
			goalShare: 0.8,
		});
		expect(exact.results.goal.reached).toBe(true);
	});

	it('shared first place: two winners are two winners', () => {
		const symmetric = scoreGame({
			...input,
			finals: [final('A'), final('B'), final('C'), final('D')],
			comparisons: [
				cmp(['kA', 'kB', 'kC'], { n1: 'kA', n2: 'kB' }),
				cmp(['kA', 'kB', 'kD'], { n1: 'kB', n2: 'kA' }),
			],
		});
		const top = symmetric.results.order.filter((o) => o.place === 1);
		expect(top.length).toBeGreaterThan(1);
		expect(symmetric.results.winnerIds.sort()).toEqual(top.map((o) => o.tableId).sort());
		const places = symmetric.results.order.map((o) => o.place);
		expect(places[places.length - 1]).toBeGreaterThan(1);
	});
});

describe('needs scoring: edge cases (5.7)', () => {
	const needIds = ['n1', 'n2'];
	const choices = [pick('n1', 'n2'), pick('n2', 'n1')];
	const base = (over: Partial<ScoreGameInput>): ScoreGameInput => ({
		needIds,
		needsVersion: V,
		choices,
		finals: [final('A'), final('B'), final('C')],
		comparisons: [],
		goalShare: 0.8,
		now: NOW,
		...over,
	});

	it('a group that never sent is not in the finals: no place, no deal; its members still compare', () => {
		const game = scoreGame(
			base({
				comparisons: [cmp(['kA', 'kB'], { n1: 'kA', n2: 'kB' }), cmp(['kB', 'kC'], { n1: 'kC' })],
			}),
		);
		expect(game.results.order.map((o) => o.tableId).sort()).toEqual(['tA', 'tB', 'tC']);
		expect(game.results.order.some((o) => o.tableId === 'tNever')).toBe(false);
		expect(game.tally.placements).toBe(3);
	});

	it('the draft taken at time-end must be non-empty and within the word limit', () => {
		expect(checkProposalText('   ').ok).toBe(false);
		expect(checkProposalText(Array(46).fill('מילה').join(' ')).ok).toBe(false);
		expect(checkProposalText('נקים גן קהילתי').ok).toBe(true);
	});

	it('a proposal hidden by the teacher is as if never sent: placements under it are ignored', () => {
		const comparisons = [
			cmp(['kA', 'kB', 'kC'], { n1: 'kA', n2: 'kB' }),
			cmp(['kA', 'kB', 'kC'], { n1: 'kA', n2: 'kA' }),
		];
		const hidden = scoreGame(base({ finals: [final('B'), final('C')], comparisons }));
		expect(hidden.results.order.map((o) => o.tableId).sort()).toEqual(['tB', 'tC']);
		// kA is gone: only s1's n2->kB counts, with a set of two (B, C).
		expect(hidden.tally.placements).toBe(1);
		expect(hidden.tally.pairs.get('kB')?.get('n2')).toMatchObject({ appeared: 1, won: 1 });
		expect(hidden.tally.pairs.has('kA')).toBe(false);
	});

	it('changed picks after going back: a placement under a row the student no longer has is ignored', () => {
		const game = scoreGame(
			base({ comparisons: [cmp(['kA', 'kB', 'kC'], { n1: 'kA', n2: 'kB' }, ['n1'])] }),
		);
		expect(game.tally.placements).toBe(1);
		expect(game.tally.pairs.get('kB')?.has('n2')).toBe(false);
	});

	it('a placement of a proposal that was not dealt, or under an unknown need, is ignored', () => {
		const game = scoreGame(
			base({ comparisons: [cmp(['kA', 'kB', 'kC'], { n1: 'kZ', ghost: 'kA' }, ['n1', 'ghost'])] }),
		);
		expect(game.tally.placements).toBe(0);
		expect(game.results.basis).toBe('none');
	});

	it('a new mix: choices, comparisons and checks of the old version are ignored everywhere', () => {
		const old = scoreGame(
			base({
				choices: [{ ranked: ['n1'], needsVersion: 0 }],
				comparisons: [cmp(['kA', 'kB', 'kC'], { n1: 'kA' }, ['n1'], 0)],
			}),
		);
		expect(old.results.basis).toBe('none');
		expect(old.points).toEqual({ n1: 1, n2: 1 });
	});

	it("a latecomer's comparison counts like any other", () => {
		const withLate = scoreGame(
			base({
				comparisons: [
					cmp(['kA', 'kB', 'kC'], { n1: 'kA' }),
					cmp(['kA', 'kB'], { n1: 'kA', n2: 'kA' }),
				],
			}),
		);
		expect(withLate.tally.pairs.get('kA')?.get('n1')).toMatchObject({ appeared: 2, won: 2 });
		expect(withLate.results.winnerIds).toEqual(['tA']);
	});

	it('nobody placed anything: every share is chance, all scores equal, no winner, basis none', () => {
		const game = scoreGame(
			base({ comparisons: [cmp(['kA', 'kB', 'kC'], {}), cmp(['kA', 'kB', 'kC'], {})] }),
		);
		expect(game.results.basis).toBe('none');
		expect(game.results.winnerIds).toEqual([]);
		expect(game.results.champions).toEqual({});
		for (const s of game.scores) expect(s.score).toBeCloseTo(1 / 3, 12);
		expect(new Set(game.results.order.map((o) => o.place)).size).toBe(1);
	});

	it('without comparisons the order is by coverage, and nobody wins', () => {
		const game = scoreGame(
			base({ finals: [final('A', { n1: 1 }), final('B', { n1: 1, n2: 1 }), final('C')] }),
		);
		expect(game.results.basis).toBe('none');
		expect(game.results.order.map((o) => o.tableId)).toEqual(['tB', 'tA', 'tC']);
		expect(game.results.winnerIds).toEqual([]);
	});

	it('no finals at all: empty order, goal not reached, talk question still named', () => {
		const game = scoreGame(base({ finals: [] }));
		expect(game.results.order).toEqual([]);
		expect(game.results.goal).toMatchObject({ best: 0, reached: false });
		expect(game.results.talkNeedId).toBe('n1');
	});

	it('no needs: nothing to score, nothing thrown', () => {
		const game = scoreGame(base({ needIds: [], choices: [] }));
		expect(game.results.talkNeedId).toBeUndefined();
		expect(game.results.order.every((o) => o.score === 0)).toBe(true);
	});

	it('a pair judged once is smoothed: one tap cannot decide the game', () => {
		// One student, one row, a lone placement for A. Without the prior A would score 1 on that need.
		const game = scoreGame(
			base({
				needIds: ['n1'],
				choices: [pick('n1')],
				comparisons: [cmp(['kA', 'kB', 'kC'], { n1: 'kA' }, ['n1'])],
			}),
		);
		const a = game.scores.find((s) => s.key === 'kA')!;
		expect(a.score).toBeCloseTo((1 + 2 / 3) / 3, 12);
		expect(a.score).toBeLessThan(0.6);
		expect(game.results.champions).toEqual({});
	});

	it('talkNeedOf: fewest answering proposals, ties by points, then order', () => {
		const finals = [final('A', { n1: 1, n2: 1, n3: 1 }), final('B', { n1: 1 })];
		expect(talkNeedOf(['n1', 'n2', 'n3'], { n1: 1, n2: 1, n3: 5 }, finals)).toBe('n3');
		expect(talkNeedOf(['n1', 'n2', 'n3'], { n1: 1, n2: 1, n3: 1 }, finals)).toBe('n2');
		expect(talkNeedOf([], {}, finals)).toBeUndefined();
	});

	it('a never-dealt proposal takes the fallback chance', () => {
		const tally = tallyJudgments([final('A')], [], ['n1'], V);
		expect(shareOf(tally, 'kA', 'n1', 0.5)).toBe(0.5);
	});
});

/** A seeded class: groups with proposals, dealt by the real dealing, judged at random. */
function randomGame(seed: number, groups = 10, perGroup = 3, needCount = 10) {
	const rng = seededRng(seed);
	const needIds = Array.from({ length: needCount }, (_, i) => `n${i + 1}`);
	const students = Array.from({ length: groups * perGroup }, (_, i) => ({
		uid: `s${i}`,
		tableId: `t${i % groups}`,
	}));
	const choices = students.map(() => {
		const ranked: string[] = [];
		const howMany = randInt(rng, 4);
		while (ranked.length < howMany) {
			const id = needIds[randInt(rng, needCount)];
			if (!ranked.includes(id)) ranked.push(id);
		}

		return pick(...ranked);
	});
	const finals: ScoredFinal[] = Array.from({ length: groups }, (_, i) => ({
		key: `k${i}`,
		tableId: `t${i}`,
		coverage: Object.fromEntries(needIds.map((n) => [n, rng() < 0.4 ? 1 : 0])),
	}));
	const dealt = dealComparisons(
		students.map((s) => ({ uid: s.uid, tableId: s.tableId })),
		finals,
		rng,
	);
	if (!dealt.ok) throw new Error('no deal');
	const comparisons = dealt.sets.map((set, i) => {
		const rows = needIds.filter(() => rng() < 0.3).slice(0, 3);
		const placements: Record<string, string> = {};
		for (const row of rows)
			if (rng() < 0.85) placements[row] = set.keys[randInt(rng, set.keys.length)];

		return cmp(set.keys, placements, rows, choices[i].needsVersion);
	});

	return { needIds, choices, finals, comparisons };
}

describe('needs scoring: properties on seeded games (30 students, 10 groups)', () => {
	const seeds = Array.from({ length: 50 }, (_, i) => 100 + i);

	it('scores, covers and shares stay in 0..1; wins never exceed appearances', () => {
		for (const seed of seeds) {
			const g = randomGame(seed);
			const game = scoreGame({ ...g, needsVersion: V, goalShare: 0.8, now: NOW });
			for (const s of game.scores) {
				expect(s.score).toBeGreaterThanOrEqual(0);
				expect(s.score).toBeLessThanOrEqual(1);
				expect(s.cover).toBeGreaterThanOrEqual(0);
				expect(s.cover).toBeLessThanOrEqual(1);
			}
			let appeared = 0;
			let won = 0;
			for (const byNeed of game.tally.pairs.values()) {
				for (const pair of byNeed.values()) {
					appeared += pair.appeared;
					won += pair.won;
					expect(pair.won).toBeLessThanOrEqual(pair.appeared);
				}
			}
			expect(won).toBeLessThanOrEqual(appeared);
			for (const f of g.finals)
				for (const n of g.needIds) {
					const share = shareOf(game.tally, f.key, n, 1 / 3);
					expect(share).toBeGreaterThanOrEqual(0);
					expect(share).toBeLessThanOrEqual(1);
				}
			expect(game.results.order).toHaveLength(10);
			expect(Math.min(...game.results.order.map((o) => o.place))).toBe(1);
		}
	});

	it('relabelling the proposals does not change the order of the scores', () => {
		for (const seed of seeds.slice(0, 20)) {
			const g = randomGame(seed);
			const rename = (i: string): string => `Z${99 - Number(i)}`;
			const relabelled = {
				...g,
				finals: g.finals.map((f) => ({
					...f,
					key: `key${rename(f.key.slice(1))}`,
					tableId: `tab${rename(f.key.slice(1))}`,
				})),
				comparisons: g.comparisons.map((c) => ({
					...c,
					dealt: c.dealt.map((k) => `key${rename(k.slice(1))}`),
					placements: Object.fromEntries(
						Object.entries(c.placements).map(([n, k]) => [n, `key${rename(k.slice(1))}`]),
					),
				})),
			};
			const a = scoreGame({ ...g, needsVersion: V, goalShare: 0.8, now: NOW });
			const b = scoreGame({ ...relabelled, needsVersion: V, goalShare: 0.8, now: NOW });
			expect(b.results.order.map((o) => [o.place, o.score])).toEqual(
				a.results.order.map((o) => [o.place, o.score]),
			);
			expect(b.results.winnerIds).toHaveLength(a.results.winnerIds.length);
			expect(b.results.goal).toEqual(a.results.goal);
		}
	});

	it('a proposal chosen at every row it appeared in beats one never chosen (even dealing)', () => {
		for (const seed of seeds.slice(0, 20)) {
			const g = randomGame(seed);
			const star = g.finals[0].key;
			const never = g.finals[1].key;
			const comparisons = g.comparisons.map((c) => {
				const placements: Record<string, string> = {};
				for (const row of c.rows) {
					const others = c.dealt.filter((k) => k !== never && k !== star);
					const choice = c.dealt.includes(star)
						? star
						: (others[row.length % others.length] ?? star);
					if (c.dealt.includes(choice)) placements[row] = choice;
				}

				return { ...c, placements };
			});
			const game = scoreGame({ ...g, comparisons, needsVersion: V, goalShare: 0.8, now: NOW });
			const score = (key: string): number => game.scores.find((s) => s.key === key)!.score;
			const starAppearances = comparisons.filter(
				(c) => c.dealt.includes(star) && c.rows.length > 0,
			).length;
			if (starAppearances > 0) expect(score(star)).toBeGreaterThan(score(never));
		}
	});

	it('is repeatable: the same input gives the same result', () => {
		const g = randomGame(7);
		const run = () =>
			JSON.stringify(scoreGame({ ...g, needsVersion: V, goalShare: 0.8, now: NOW }).results);
		expect(run()).toBe(run());
	});
});
