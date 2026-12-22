import type { Coverage } from './needsDocs';

/**
 * Needs game: scoring (architecture 5, brief D9, D25, D26). Pure: no Firestore, no
 * clock (`now` is a parameter), and it sees only coverage degrees (0..1), points and
 * placements, never a proposal's body. Run on the server only; phones display.
 */

/** First, second, third place of a pick (brief D9). */
export const PICK_POINTS: readonly number[] = [2, 1.5, 1];
/** A (proposal, need) pair judged fewer times than this cannot make a champion (D26). */
export const MIN_JUDGMENTS = 2;
/** Weight of "what chance alone gives" against real placements (D26). */
export const PRIOR_WEIGHT = 2;
/** Floats closer than this are a tie. */
export const SCORE_EPSILON = 1e-9;

export interface PointsChoice {
	ranked: readonly string[];
	needsVersion: number;
}

export interface NeedPoints {
	points: Record<string, number>;
	total: number;
	/** Nobody picked: every need weighs 1 so the rest of the game still works. */
	nobodyPicked: boolean;
}

/** The ids of a choice that count: current ids only, first of a repeat, at most one per place. */
function countedRanks(
	ranked: readonly string[],
	known: ReadonlySet<string>,
	places: number,
): string[] {
	const out: string[] = [];
	for (const id of ranked) {
		if (out.length >= places) break;
		if (known.has(id) && !out.includes(id)) out.push(id);
	}

	return out;
}

/**
 * D9: points(n) = sum over counted choices of the weight of n's place. A choice counts
 * when its `needsVersion` is the game's; unknown ids and repeats are dropped, then places
 * close up. Fewer than three picked counts with each place's points.
 */
export function needPoints(
	needIds: readonly string[],
	choices: readonly PointsChoice[],
	needsVersion: number,
	weights: readonly number[] = PICK_POINTS,
): NeedPoints {
	const known = new Set(needIds);
	const points: Record<string, number> = Object.fromEntries(needIds.map((id) => [id, 0]));
	for (const choice of choices) {
		if (choice.needsVersion !== needsVersion) continue;
		countedRanks(choice.ranked, known, weights.length).forEach((id, place) => {
			points[id] += weights[place];
		});
	}
	const total = needIds.reduce((sum, id) => sum + points[id], 0);
	if (total > 0) return { points, total, nobodyPicked: false };

	return {
		points: Object.fromEntries(needIds.map((id) => [id, 1])),
		total: needIds.length,
		nobodyPicked: true,
	};
}

/** A degree is a number in 0..1; anything else counts 0. */
function degreeOf(coverage: Coverage, needId: string): number {
	const value = coverage[needId];

	return typeof value === 'number' && Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0;
}

/** 5.2: share of the need points a proposal answers, 0..1. Feedback and the class goal; never the winner. */
export function coverScore(need: NeedPoints, coverage: Coverage): number {
	if (need.total <= 0) return 0;
	let sum = 0;
	for (const [needId, weight] of Object.entries(need.points))
		sum += weight * degreeOf(coverage, needId);

	return sum / need.total;
}

export interface ScoredFinal {
	/** Opaque key the comparisons use. */
	key: string;
	tableId: string;
	coverage: Coverage;
}

export interface ScoredComparison {
	needsVersion: number;
	rows: readonly string[];
	/** Keys dealt, 2 or 3. */
	dealt: readonly string[];
	/** needId -> key. */
	placements: Readonly<Record<string, string>>;
}

/** What one (proposal, need) pair collected. */
export interface PairTally {
	/** Times it could have been chosen for this need: dealt, need in rows, a placement made. */
	appeared: number;
	/** Times it was chosen. */
	won: number;
	/** What chance alone would give: sum of 1 / dealt size over the appearances. */
	chance: number;
}

export interface Tally {
	pairs: Map<string, Map<string, PairTally>>;
	/** Per proposal: students dealt it and the sum of 1 / dealt size, for the neutral prior. */
	dealtTo: Map<string, { students: number; chance: number }>;
	placements: number;
}

/** 5.3: counts A, W and C. Placements that break a rule (stale version, row not judged, key not dealt or hidden) are ignored. */
export function tallyJudgments(
	finals: readonly ScoredFinal[],
	comparisons: readonly ScoredComparison[],
	needIds: readonly string[],
	needsVersion: number,
): Tally {
	const keys = new Set(finals.map((f) => f.key));
	const known = new Set(needIds);
	const tally: Tally = { pairs: new Map(), dealtTo: new Map(), placements: 0 };
	for (const c of comparisons) {
		if (c.needsVersion !== needsVersion) continue;
		const dealt = c.dealt.filter((k, i) => keys.has(k) && c.dealt.indexOf(k) === i);
		if (dealt.length === 0) continue;
		const rows = c.rows.filter((id) => known.has(id));
		for (const key of dealt) {
			const to = tally.dealtTo.get(key) ?? { students: 0, chance: 0 };
			tally.dealtTo.set(key, { students: to.students + 1, chance: to.chance + 1 / dealt.length });
		}
		for (const needId of rows) {
			const placed = c.placements[needId];
			if (placed === undefined || !dealt.includes(placed)) continue;
			tally.placements++;
			for (const key of dealt) {
				const byNeed = tally.pairs.get(key) ?? new Map<string, PairTally>();
				const pair = byNeed.get(needId) ?? { appeared: 0, won: 0, chance: 0 };
				pair.appeared++;
				pair.chance += 1 / dealt.length;
				if (placed === key) pair.won++;
				byNeed.set(needId, pair);
				tally.pairs.set(key, byNeed);
			}
		}
	}

	return tally;
}

/**
 * share(p, n) = (W + K * prior) / (A + K), prior = C / A. A pair never judged takes the
 * neutral prior (the chance of the sets the proposal was dealt in, 1/3 when all were
 * dealt three), not zero. `fallbackChance` is used when the proposal was never dealt.
 */
export function shareOf(tally: Tally, key: string, needId: string, fallbackChance: number): number {
	const pair = tally.pairs.get(key)?.get(needId);
	if (pair && pair.appeared > 0) {
		const prior = pair.chance / pair.appeared;

		return (pair.won + PRIOR_WEIGHT * prior) / (pair.appeared + PRIOR_WEIGHT);
	}
	const to = tally.dealtTo.get(key);

	return to && to.students > 0 ? to.chance / to.students : fallbackChance;
}

/** Equal within SCORE_EPSILON counts 0; else the sign of b - a (descending order). */
export function compareDesc(a: number, b: number): number {
	return Math.abs(a - b) <= SCORE_EPSILON ? 0 : b - a;
}
