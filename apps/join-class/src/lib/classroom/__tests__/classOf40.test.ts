import { describe, expect, it } from 'vitest';
import { CLASS_BATCH_SIZE, type Statement } from '@freedi/shared-types';
import { selectBatch } from '../proposalSampler';
import { serveNextBatch, startBoard, servedIds, type Board } from '../allProposalsBoard';

/**
 * A class of 40 at "כל ההצעות", simulated with the real board and sampler: 10 tables of 4,
 * two proposals per table, every phone sees the 18 proposals of the other tables. Ratings
 * update the proposal's aggregate at once (what the evaluation trigger does on the server),
 * so the Thompson sampler of the next phone sees them.
 */

const NOW = 1_800_000_000_000;
const MINUTE = 60_000;
const TABLES = 10;
const PER_TABLE = 2;
const SEATS = 4;
const STUDENTS = TABLES * SEATS;

function seeded(seed: number): () => number {
	let a = seed;

	return () => {
		a = (a + 0x6d2b79f5) | 0;
		let t = Math.imul(a ^ (a >>> 15), 1 | a);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;

		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

interface Sim {
	proposals: Statement[];
	tableOf: (student: number) => number;
	tableOfProposal: Map<string, number>;
	quality: Map<string, number>;
	raters: Map<string, number>;
}

function makeClass(random: () => number): Sim {
	const proposals: Statement[] = [];
	const tableOfProposal = new Map<string, number>();
	const quality = new Map<string, number>();
	for (let table = 0; table < TABLES; table++) {
		for (let k = 0; k < PER_TABLE; k++) {
			const id = `t${table + 1}-${k + 1}`;
			tableOfProposal.set(id, table);
			quality.set(id, random() * 1.6 - 0.8);
			// written during the last 10 minutes of the Proposals step
			const createdAt = NOW - Math.floor(random() * 10) * MINUTE;
			proposals.push({
				statementId: id,
				statement: id,
				createdAt,
				evaluation: { numberOfEvaluators: 0, sumEvaluations: 0, sumSquaredEvaluations: 0 },
			} as unknown as Statement);
		}
	}

	return {
		proposals,
		tableOf: (student) => student % TABLES,
		tableOfProposal,
		quality,
		raters: new Map(proposals.map((p) => [p.statementId, 0])),
	};
}

function rate(sim: Sim, proposal: Statement, random: () => number): void {
	const q = sim.quality.get(proposal.statementId) ?? 0;
	const score = Math.max(-1, Math.min(1, q + (random() - 0.5)));
	const ev = proposal.evaluation as {
		numberOfEvaluators: number;
		sumEvaluations: number;
		sumSquaredEvaluations: number;
	};
	ev.numberOfEvaluators += 1;
	ev.sumEvaluations += score;
	ev.sumSquaredEvaluations += score * score;
	sim.raters.set(proposal.statementId, (sim.raters.get(proposal.statementId) ?? 0) + 1);
}

function shuffled(n: number, random: () => number): number[] {
	const order = Array.from({ length: n }, (_, i) => i);
	for (let i = n - 1; i > 0; i--) {
		const j = Math.floor(random() * (i + 1));
		[order[i], order[j]] = [order[j], order[i]];
	}

	return order;
}

/** Every phone rates its whole board, then gets the next batch; `rounds` batches each. */
function runClass(seed: number, rounds: number) {
	const random = seeded(seed);
	const sim = makeClass(random);
	const boards: Board[] = [];
	const batchSizes: number[][] = Array.from({ length: STUDENTS }, () => []);
	const ownServed: number[] = [];
	const rated = Array.from({ length: STUDENTS }, () => new Set<string>());
	const pools = Array.from({ length: STUDENTS }, (_, s) =>
		sim.proposals.filter((p) => sim.tableOfProposal.get(p.statementId) !== sim.tableOf(s)),
	);
	const sample = (c: readonly Statement[]) => selectBatch(c, { random, now: NOW });
	const afterRound: number[][] = [];
	for (let round = 0; round < rounds; round++) {
		// the phones reach each batch in a different order, ratings land as they go
		for (const s of shuffled(STUDENTS, random)) {
			const isRated = (id: string) => rated[s].has(id);
			const before = boards[s];
			const board = before
				? serveNextBatch(before, pools[s], sample)
				: startBoard(pools[s], isRated, sample);
			boards[s] = board;
			const newIds = board.batches[board.batches.length - 1].ids;
			if (board === before) continue;
			batchSizes[s].push(newIds.length);
			for (const id of newIds) {
				if (sim.tableOfProposal.get(id) === sim.tableOf(s)) ownServed.push(s);
				const proposal = pools[s].find((p) => p.statementId === id);
				if (proposal) rate(sim, proposal, random);
				rated[s].add(id);
			}
		}
		afterRound.push([...sim.raters.values()]);
	}

	return { sim, boards, batchSizes, ownServed, afterRound, pools };
}

describe('a class of 40 at "all proposals" (Thompson sampling, batches of 6)', () => {
	it('serves every phone 6 at a time: 6 + 6 + 6 for the 18 proposals of the other tables', () => {
		const { batchSizes, ownServed, boards, pools } = runClass(1, 4);
		expect(CLASS_BATCH_SIZE).toBe(6);
		for (let s = 0; s < STUDENTS; s++) {
			expect(batchSizes[s]).toEqual([6, 6, 6]);
			expect(servedIds(boards[s]).size).toBe(pools[s].length);
		}
		expect(ownServed).toEqual([]);
	});

	it('after one batch each, every proposal has raters and the strong ones have the most', () => {
		for (const seed of [1, 2, 3, 4, 5]) {
			const { sim } = runClass(seed, 1);
			const byQuality = [...sim.proposals].sort(
				(a, b) => (sim.quality.get(b.statementId) ?? 0) - (sim.quality.get(a.statementId) ?? 0),
			);
			const raters = byQuality.map((p) => sim.raters.get(p.statementId) ?? 0);
			const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
			// 40 phones x 6 = 240 ratings over 20 proposals
			expect(raters.reduce((a, b) => a + b, 0)).toBe(STUDENTS * CLASS_BATCH_SIZE);
			// nobody's proposal is buried: each one already reached some phones
			expect(Math.min(...raters)).toBeGreaterThanOrEqual(1);
			// Thompson/UCB leans to the promising ones: the top five got more raters than the bottom five
			expect(mean(raters.slice(0, 5))).toBeGreaterThan(2 * mean(raters.slice(-5)));
		}
	});
});
