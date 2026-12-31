import {
	consensusResults,
	dealComparisons,
	handOutClass,
	handOutSet,
	scoreGame,
} from '../../models/classroom/needs';
import type { RatedGroupProposal, StudentRatings } from '../../models/classroom/needs';
import { randInt, seededRng } from './seededRng';

/**
 * An invented class for the rating's simulation test: 30 students in 15 groups of two, 15
 * proposals whose "true" quality is known, and 5 students who do not rate honestly. The same
 * class is run through the rating with faces and through the old comparison of three.
 */

export const SIM_GROUPS = 15;
export const SIM_GROUP_SIZE = 2;
/** The "true" quality of each proposal; proposal 0 is always the best. */
export type Field = (proposal: number) => number;
/** A close field: 0.7, 0.6 … -0.7. The best is one step above the second. */
export const CLOSE_FIELD: Field = (proposal) => 0.7 - proposal * 0.1;
/** One proposal clearly the best: 0.8, then 0.5, 0.4 … -0.8. */
export const CLEAR_FIELD: Field = (proposal) => (proposal === 0 ? 0.8 : 0.6 - proposal * 0.1);
/** How far one honest student's view of a proposal strays from its true quality (standard deviation). */
const VIEW_NOISE = 0.4;
/** After the first set: the chance a student asks for a second, and then for a third. */
const ASKS_MORE = [0.6, 0.4];
const RULES = { minRatings: 3, minRatingsShare: 0.2, goalScore: 0.3, closeScore: 0.1 };
const BATCH = 5;
const FACES = [-1, -0.5, 0, 0.5, 1];

type Rng = () => number;
type Habit = 'honest' | 'random' | 'oneFace' | 'allSad';

interface SimStudent {
	uid: string;
	tableId: string;
	habit: Habit;
	/** The one face of a student who gives everything the same. */
	face: number;
}

/** Five jokers, in five different groups: two random, two with one face for all, one all sad. */
const JOKERS: Habit[] = ['random', 'random', 'oneFace', 'oneFace', 'allSad'];

function classOf(rng: Rng): SimStudent[] {
	return Array.from({ length: SIM_GROUPS * SIM_GROUP_SIZE }, (_, i) => ({
		uid: `s${i}`,
		tableId: `t${i % SIM_GROUPS}`,
		habit: JOKERS[i] ?? 'honest',
		face: FACES[randInt(rng, FACES.length)],
	}));
}

/** Box-Muller: one draw from a normal distribution around 0. */
function noise(rng: Rng, deviation: number): number {
	const u = Math.max(rng(), Number.EPSILON);

	return deviation * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rng());
}

const viewOf = (quality: number, rng: Rng): number => quality + noise(rng, VIEW_NOISE);

const nearestFace = (view: number): number =>
	Math.min(1, Math.max(-1, Math.round(view * 2) / 2)) + 0;

function faceOf(student: SimStudent, quality: number, rng: Rng): number {
	if (student.habit === 'random') return FACES[randInt(rng, FACES.length)];
	if (student.habit === 'oneFace') return student.face;
	if (student.habit === 'allSad') return -1;

	return nearestFace(viewOf(quality, rng));
}

const indexOf = (key: string): number => Number(key.slice(1));

export interface SimOutcome {
	/** The truly best proposal is the one clear winner. */
	bestWins: boolean;
	/** It is the winner, or one of the leading proposals (old method: one of those in first place). */
	bestOnTop: boolean;
	/** Its position by score, from 1. */
	bestPosition: number;
	/** How many proposals are shown on top: 1 for a winner, more for leading or shared first place. */
	onTop: number;
	/** Students who judged the proposal that was judged least, and the one judged most. */
	fewest: number;
	most: number;
}

/** The rating with faces: a first set for everyone, then more for those who ask. */
export function simulateRating(seed: number, field: Field = CLOSE_FIELD): SimOutcome {
	const rng = seededRng(seed);
	const students = classOf(rng);
	const proposals: RatedGroupProposal[] = Array.from({ length: SIM_GROUPS }, (_, i) => ({
		key: `k${i}`,
		tableId: `t${i}`,
		groupSize: SIM_GROUP_SIZE,
	}));
	const ratings = new Map<string, Record<string, number>>(students.map(({ uid }) => [uid, {}]));
	const rate = (student: SimStudent, keys: readonly string[]): void => {
		const mine = ratings.get(student.uid) ?? {};
		for (const key of keys) mine[key] = faceOf(student, field(indexOf(key)), rng);
	};
	const first = handOutClass(
		students.map(({ uid, tableId }) => ({ uid, tableId, seen: new Set<string>(), count: BATCH })),
		proposals,
		{},
		rng,
	);
	const { load } = first;
	for (const student of students) rate(student, first.sets.get(student.uid)?.keys ?? []);
	for (const chance of ASKS_MORE) {
		for (const student of students) {
			if (rng() >= chance) continue;
			const seen = new Set(Object.keys(ratings.get(student.uid) ?? {}));
			const { keys } = handOutSet(
				{ proposals, tableId: student.tableId, seen, load, count: BATCH },
				rng,
			);
			for (const key of keys) load[key] = (load[key] ?? 0) + 1;
			rate(student, keys);
		}
	}
	const rated: StudentRatings[] = students.map(({ uid, tableId }) => ({
		uid,
		tableId,
		ratings: ratings.get(uid) ?? {},
	}));
	const result = consensusResults({
		proposals,
		students: rated,
		studentCount: students.length,
		rules: RULES,
	});
	const top = [...result.winnerIds, ...result.leadingIds];
	const counts = result.proposals.map(({ n }) => n);

	return {
		bestWins: result.winnerIds.includes('t0'),
		bestOnTop: top.includes('t0'),
		bestPosition: result.proposals.findIndex(({ tableId }) => tableId === 't0') + 1,
		onTop: top.length,
		fewest: Math.min(...counts),
		most: Math.max(...counts),
	};
}

const NEED_IDS = Array.from({ length: 10 }, (_, i) => `n${i + 1}`);

function threeNeeds(rng: Rng): string[] {
	const left = [...NEED_IDS];

	return Array.from({ length: 3 }, () => left.splice(randInt(rng, left.length), 1)[0]);
}

/** Under one need, the proposal of the three the student places: honest = the one they find best. */
function placedKey(student: SimStudent, dealt: readonly string[], field: Field, rng: Rng): string {
	if (student.habit === 'oneFace' || student.habit === 'allSad') return dealt[0];
	if (student.habit === 'random') return dealt[randInt(rng, dealt.length)];
	const views = dealt.map((key) => viewOf(field(indexOf(key)), rng));

	return dealt[views.indexOf(Math.max(...views))];
}

/** The same class under the old step: three proposals each, one placed under each of three needs. */
export function simulateComparison(seed: number, field: Field = CLOSE_FIELD): SimOutcome {
	const rng = seededRng(seed);
	const students = classOf(rng);
	const finals = Array.from({ length: SIM_GROUPS }, (_, i) => ({ key: `k${i}`, tableId: `t${i}` }));
	const deal = dealComparisons(students, finals, rng);
	if (!deal.ok) throw new Error('expected a deal');
	const choices = students.map(() => ({ ranked: threeNeeds(rng), needsVersion: 1 }));
	const comparisons = students.map((student, i) => {
		const dealt = deal.sets.find(({ uid }) => uid === student.uid)?.keys ?? [];
		const rows = choices[i].ranked;

		return {
			needsVersion: 1,
			rows,
			dealt,
			placements: Object.fromEntries(
				rows.map((needId) => [needId, placedKey(student, dealt, field, rng)]),
			),
		};
	});
	const { results } = scoreGame({
		needIds: NEED_IDS,
		needsVersion: 1,
		choices,
		finals: finals.map((final) => ({ ...final, coverage: {} })),
		comparisons,
		goalShare: 0.8,
		now: 0,
	});
	const dealtTimes = finals.map(
		({ key }) => deal.sets.filter(({ keys }) => keys.includes(key)).length,
	);

	return {
		bestWins: results.winnerIds.length === 1 && results.winnerIds[0] === 't0',
		bestOnTop: results.winnerIds.includes('t0'),
		bestPosition: results.order.findIndex(({ tableId }) => tableId === 't0') + 1,
		onTop: results.winnerIds.length,
		fewest: Math.min(...dealtTimes),
		most: Math.max(...dealtTimes),
	};
}

export interface SimSummary {
	runs: number;
	bestWins: number;
	bestOnTop: number;
	/** The truly best proposal has the highest score. */
	bestFirst: number;
	/** It is among the three highest scores. */
	bestInThree: number;
	meanOnTop: number;
	/** Over all runs: the fewest students who judged a proposal, and the widest gap inside one class. */
	fewest: number;
	widestGap: number;
}

/** Shares over `runs` seeds, each between 0 and 1. */
export function summarize(simulate: (seed: number) => SimOutcome, runs: number): SimSummary {
	const all = Array.from({ length: runs }, (_, i) => simulate(i + 1));
	const share = (is: (outcome: SimOutcome) => boolean): number => all.filter(is).length / runs;

	return {
		runs,
		bestWins: share((o) => o.bestWins),
		bestOnTop: share((o) => o.bestOnTop),
		bestFirst: share((o) => o.bestPosition === 1),
		bestInThree: share((o) => o.bestPosition >= 1 && o.bestPosition <= 3),
		meanOnTop: all.reduce((sum, o) => sum + o.onTop, 0) / runs,
		fewest: Math.min(...all.map((o) => o.fewest)),
		widestGap: Math.max(...all.map((o) => o.most - o.fewest)),
	};
}
