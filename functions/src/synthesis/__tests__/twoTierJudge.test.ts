jest.mock('firebase-functions', () => ({
	logger: {
		info: jest.fn(),
		warn: jest.fn(),
		error: jest.fn(),
		debug: jest.fn(),
	},
}));

const mockJudgeCached = jest.fn();
jest.mock('../../services/verdict-cache-service', () => ({
	judgeSemanticEquivalenceCached: (...args: unknown[]) => mockJudgeCached(...args),
}));

import { twoTierJudge, pickMedoid, type ClusterMember } from '../twoTierJudge';
import type {
	EquivalencePair,
	EquivalenceResult,
} from '../../services/semantic-equivalence-service';

/**
 * twoTierJudge cuts LLM verification cost by:
 *   - NEVER auto-accepting on similarity (every member above 0.60 is judged)
 *   - auto-rejecting cosine < 0.60 (no LLM)
 *   - LLM on everything at or above 0.60
 *   - judging member↔medoid (linear) instead of all-pairs (quadratic)
 *
 * These tests pin those branches without making real LLM calls.
 */

function makeMember(id: string, text: string, base: number, dim = 8): ClusterMember {
	const embedding: number[] = new Array(dim);
	for (let i = 0; i < dim; i++) embedding[i] = base + i * 1e-6;

	return { id, text, embedding };
}

// Build a member with a target cosine to base = [1, 0, ...] AND mutually
// low cosine to all other members built the same way. Achieved by placing
// each member's "orthogonal" component in its OWN dimension, indexed by
// `axis`. This makes `base` unambiguously the medoid in every test below
// because it's equidistant to everyone while members are far from each
// other.
function memberWithCosineToBase(
	id: string,
	text: string,
	cos: number,
	axis: number,
	dim = 16,
): ClusterMember {
	const sin = Math.sqrt(Math.max(0, 1 - cos * cos));
	const embedding: number[] = new Array(dim).fill(0);
	embedding[0] = cos;
	if (axis < 1 || axis >= dim) throw new Error('axis must be in [1, dim)');
	embedding[axis] = sin;

	return { id, text, embedding };
}

const baseMedoid: ClusterMember = (() => {
	const dim = 16;
	const embedding: number[] = new Array(dim).fill(0);
	embedding[0] = 1;

	return { id: 'medoid', text: 'medoid text', embedding };
})();

beforeEach(() => {
	mockJudgeCached.mockReset();
});

describe('pickMedoid', () => {
	it('returns the only member when given one', () => {
		const m = makeMember('a', 't', 0.5);
		const embeddings = new Map([[m.id, m.embedding]]);
		expect(pickMedoid([m.id], embeddings)).toBe('a');
	});

	it('picks the member with highest mean cosine to the others', () => {
		// a, b are tightly clustered around base=0.1; c is an outlier.
		// medoid should be a or b (high mean to each other), not c.
		const a = makeMember('a', 'a', 0.1);
		const b = makeMember('b', 'b', 0.1);
		const c: ClusterMember = (() => {
			const dim = 8;
			const embedding = new Array(dim).fill(0);
			embedding[7] = 1; // orthogonal to a, b which span the first dims

			return { id: 'c', text: 'c', embedding };
		})();
		const embeddings = new Map([
			[a.id, a.embedding],
			[b.id, b.embedding],
			[c.id, c.embedding],
		]);
		const medoid = pickMedoid([a.id, b.id, c.id], embeddings);
		expect(['a', 'b']).toContain(medoid);
	});
});

describe('twoTierJudge', () => {
	it('sends a 0.97-cosine member to the judge and excludes it when the judge says opposite', async () => {
		// Similarity may nominate a member; it never approves one. A stance-reversed
		// near-duplicate sits at ~0.97 and must not be auto-accepted.
		const m1 = memberWithCosineToBase('m1', 't1', 0.97, 1);
		const m2 = memberWithCosineToBase('m2', 't2', 0.99, 2);
		const members = new Map<string, ClusterMember>([
			[baseMedoid.id, baseMedoid],
			[m1.id, m1],
			[m2.id, m2],
		]);
		mockJudgeCached.mockImplementation(async (pairs: EquivalencePair[]) =>
			pairs.map((p) => ({
				pairId: p.pairId,
				verdict: p.pairId.includes('m1') ? 'opposite' : 'same',
				reason: 'mocked',
			})),
		);

		const result = await twoTierJudge(
			[{ clusterId: 'c1', memberIds: [baseMedoid.id, m1.id, m2.id] }],
			members,
		);

		expect(mockJudgeCached).toHaveBeenCalledTimes(1);
		expect(mockJudgeCached.mock.calls[0][0]).toHaveLength(2);
		expect(result.stats.autoAcceptCount).toBe(0);
		expect(result.stats.grayBandCount).toBe(2);
		expect(result.verifiedClusters).toHaveLength(1);
		expect(result.verifiedClusters[0].memberIds.sort()).toEqual(['m2', 'medoid']);
		expect(result.verifiedClusters[0].dissentMemberIds).toEqual(['m1']);
	});

	it('an explicit autoAcceptBand is still honoured for a caller that passes one', async () => {
		const m1 = memberWithCosineToBase('m1', 't1', 0.99, 1);
		const members = new Map<string, ClusterMember>([
			[baseMedoid.id, baseMedoid],
			[m1.id, m1],
		]);

		const result = await twoTierJudge(
			[{ clusterId: 'c1', memberIds: [baseMedoid.id, m1.id] }],
			members,
			{ autoAcceptBand: 0.94 },
		);

		expect(mockJudgeCached).not.toHaveBeenCalled();
		expect(result.stats.autoAcceptCount).toBe(1);
	});

	it('auto-rejects members with cosine < 0.60 without calling LLM', async () => {
		// All four members are far from medoid → cluster fails the keepThreshold.
		const far1 = memberWithCosineToBase('f1', 'f1', 0.5, 1);
		const far2 = memberWithCosineToBase('f2', 'f2', 0.4, 2);
		const far3 = memberWithCosineToBase('f3', 'f3', 0.3, 3);
		const members = new Map<string, ClusterMember>([
			[baseMedoid.id, baseMedoid],
			[far1.id, far1],
			[far2.id, far2],
			[far3.id, far3],
		]);

		const result = await twoTierJudge(
			[{ clusterId: 'c1', memberIds: [baseMedoid.id, far1.id, far2.id, far3.id] }],
			members,
		);

		expect(mockJudgeCached).not.toHaveBeenCalled();
		expect(result.stats.autoRejectCount).toBe(3);
		expect(result.verifiedClusters).toHaveLength(0);
		expect(result.droppedClusters).toHaveLength(1);
	});

	it('routes gray-band [0.60, 0.94) members through the LLM judge', async () => {
		const gray1 = memberWithCosineToBase('g1', 'g1', 0.88, 1);
		const gray2 = memberWithCosineToBase('g2', 'g2', 0.85, 2);
		const members = new Map<string, ClusterMember>([
			[baseMedoid.id, baseMedoid],
			[gray1.id, gray1],
			[gray2.id, gray2],
		]);

		mockJudgeCached.mockImplementation(async (pairs: EquivalencePair[]) => {
			return pairs.map((p) => ({
				pairId: p.pairId,
				verdict: 'same',
				reason: 'mocked',
			})) as EquivalenceResult[];
		});

		const result = await twoTierJudge(
			[{ clusterId: 'c1', memberIds: [baseMedoid.id, gray1.id, gray2.id] }],
			members,
		);

		expect(mockJudgeCached).toHaveBeenCalledTimes(1);
		const calledPairs = mockJudgeCached.mock.calls[0][0] as EquivalencePair[];
		expect(calledPairs).toHaveLength(2);
		expect(result.stats.grayBandCount).toBe(2);
		expect(result.stats.llmCallsMade).toBe(2);
		expect(result.verifiedClusters).toHaveLength(1);
	});

	it('routes a 0.73-cosine member (formerly auto-rejected at 0.82) to the LLM, not dissent', async () => {
		// Regression: same-idea paraphrases can sit ~0.73 cosine to the medoid —
		// inside the OLD reject band (0.82) but above the corrected floor (0.60).
		// They must now be LLM-judged, not silently demoted to dissent.
		const para1 = memberWithCosineToBase('p1', 'p1', 0.73, 1);
		const para2 = memberWithCosineToBase('p2', 'p2', 0.75, 2);
		const members = new Map<string, ClusterMember>([
			[baseMedoid.id, baseMedoid],
			[para1.id, para1],
			[para2.id, para2],
		]);

		mockJudgeCached.mockImplementation(async (pairs: EquivalencePair[]) => {
			return pairs.map((p) => ({
				pairId: p.pairId,
				verdict: 'same',
				reason: 'mocked',
			})) as EquivalenceResult[];
		});

		const result = await twoTierJudge(
			[{ clusterId: 'c1', memberIds: [baseMedoid.id, para1.id, para2.id] }],
			members,
		);

		// Both members reached the LLM (gray band) rather than being auto-rejected.
		expect(result.stats.autoRejectCount).toBe(0);
		expect(result.stats.grayBandCount).toBe(2);
		expect(mockJudgeCached).toHaveBeenCalledTimes(1);
		// LLM said "same" → cluster kept intact, all three members.
		expect(result.verifiedClusters).toHaveLength(1);
		expect(result.verifiedClusters[0].memberIds.sort()).toEqual(['medoid', 'p1', 'p2']);
	});

	it('excludes a single auto-rejected outlier from an otherwise >=80%-agreeing cluster', async () => {
		// Regression (precision): 1 medoid + 4 members. Four auto-accept (cosine
		// 0.99); one is an off-topic outlier (cosine 0.5 < 0.60 reject band).
		// agreed = 4/5 = 0.80 >= keepThreshold. The OLD keep branch kept the FULL
		// cluster, absorbing the outlier. The synth must now contain only the 4
		// agreed members; the outlier is left unclustered (telemetry only).
		const a1 = memberWithCosineToBase('a1', 'a1', 0.99, 1);
		const a2 = memberWithCosineToBase('a2', 'a2', 0.98, 2);
		const a3 = memberWithCosineToBase('a3', 'a3', 0.97, 3);
		const outlier = memberWithCosineToBase('outlier', 'off-topic', 0.5, 4);
		const members = new Map<string, ClusterMember>([
			[baseMedoid.id, baseMedoid],
			[a1.id, a1],
			[a2.id, a2],
			[a3.id, a3],
			[outlier.id, outlier],
		]);
		// The judge agrees with all three high-cosine members (it is the only
		// thing that can approve them now).
		mockJudgeCached.mockImplementation(async (pairs: EquivalencePair[]) =>
			pairs.map((p) => ({ pairId: p.pairId, verdict: 'same', reason: 'mocked' })),
		);

		const result = await twoTierJudge(
			[
				{
					clusterId: 'c1',
					memberIds: [baseMedoid.id, a1.id, a2.id, a3.id, outlier.id],
				},
			],
			members,
		);

		// The three high-cosine members are judged (one batch of 3), the outlier
		// is auto-rejected without a call.
		expect(mockJudgeCached).toHaveBeenCalledTimes(1);
		expect(mockJudgeCached.mock.calls[0][0]).toHaveLength(3);
		expect(result.stats.autoAcceptCount).toBe(0);
		expect(result.stats.autoRejectCount).toBe(1);

		// Cluster kept (>=80% agree) but the outlier is NOT in the synth.
		expect(result.verifiedClusters).toHaveLength(1);
		const synth = result.verifiedClusters[0];
		expect(synth.memberIds).not.toContain('outlier');
		expect(synth.memberIds.sort()).toEqual(['a1', 'a2', 'a3', 'medoid']);
		// Outlier surfaced as dissent telemetry, not refined into a new cluster
		// (a lone member can't form a clique).
		expect(synth.dissentMemberIds).toEqual(['outlier']);
		expect(result.refinedFromDissent).toHaveLength(0);
	});

	it('drops a cluster when fewer than splitFloor (50%) members agree', async () => {
		// 1 medoid + 3 members. Auto-rejected (cosine 0.4) → 0% agreement
		// 0/3 = 0 < 0.5 floor → cluster dropped.
		const m1 = memberWithCosineToBase('m1', 'm1', 0.4, 1);
		const m2 = memberWithCosineToBase('m2', 'm2', 0.4, 2);
		const m3 = memberWithCosineToBase('m3', 'm3', 0.4, 3);
		const members = new Map<string, ClusterMember>([
			[baseMedoid.id, baseMedoid],
			[m1.id, m1],
			[m2.id, m2],
			[m3.id, m3],
		]);

		const result = await twoTierJudge(
			[{ clusterId: 'c1', memberIds: [baseMedoid.id, m1.id, m2.id, m3.id] }],
			members,
		);

		expect(result.verifiedClusters).toHaveLength(0);
		expect(result.droppedClusters).toHaveLength(1);
	});

	it('with maxLlmCalls 1 and three gray-band members only the judged-and-agreed one is kept', async () => {
		// The cap never converts unjudged members into accepted ones.
		const g1 = memberWithCosineToBase('g1', 'g1', 0.87, 1);
		const g2 = memberWithCosineToBase('g2', 'g2', 0.87, 2);
		const g3 = memberWithCosineToBase('g3', 'g3', 0.87, 3);
		const members = new Map<string, ClusterMember>([
			[baseMedoid.id, baseMedoid],
			[g1.id, g1],
			[g2.id, g2],
			[g3.id, g3],
		]);
		mockJudgeCached.mockImplementation(async (pairs: EquivalencePair[]) =>
			pairs.map((p) => ({ pairId: p.pairId, verdict: 'same', reason: 'mocked' })),
		);

		const result = await twoTierJudge(
			[{ clusterId: 'c1', memberIds: [baseMedoid.id, g1.id, g2.id, g3.id] }],
			members,
			{ maxLlmCalls: 1, splitFloor: 0.25 },
		);

		expect(result.stats.llmCallsCapped).toBe(true);
		expect(result.stats.llmCallsMade).toBe(1);
		expect(result.verifiedClusters).toHaveLength(1);
		expect(result.verifiedClusters[0].memberIds.sort()).toEqual(['g1', 'medoid']);
		expect(result.verifiedClusters.some((c) => c.verifiedBy === 'cosine-only')).toBe(false);
		expect(result.refinedFromDissent).toHaveLength(0);
	});

	it('drops singleton-only clusters as not meaningfully verifiable', async () => {
		const m1 = memberWithCosineToBase('m1', 'm1', 0.99, 1);
		const members = new Map<string, ClusterMember>([[m1.id, m1]]);

		const result = await twoTierJudge([{ clusterId: 'c1', memberIds: [m1.id] }], members);

		expect(result.verifiedClusters).toHaveLength(0);
		expect(result.droppedClusters).toHaveLength(1);
		expect(result.droppedClusters[0].reason).toBe('singleton');
	});
});
