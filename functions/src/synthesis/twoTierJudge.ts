import { logger } from 'firebase-functions';
import {
	judgeSemanticEquivalenceCached,
	type CachedJudgeOptions,
} from '../services/verdict-cache-service';
import {
	type EquivalencePair,
	type EquivalenceResult,
} from '../services/semantic-equivalence-service';
import { cosineSimilarity } from './bulkCluster';
import { pairKey, refineComponent } from './completeLinkage';

/**
 * Two-tier verification of cluster candidates.
 *
 * Replaces all-pairs LLM judging — which scales as O(N²) inside a cluster —
 * with a centroid-anchored, cosine-banded approach:
 *
 *   For each cluster:
 *     1. Pick the *medoid* (member with the highest mean cosine to the
 *        rest). The medoid is the most "central" wording inside the cluster.
 *     2. For each non-medoid member m, compute cosine(m, medoid).
 *     3. Apply the verification band:
 *          cosine ≥ AUTO_ACCEPT_BAND (off by default)  →  treat as equivalent without LLM
 *          cosine <  AUTO_REJECT_BAND (0.60) →  treat as dissent without LLM
 *          cosine in gray band               →  call LLM judge member↔medoid
 *
 *        The reject band is deliberately LOW (a "clearly unrelated" floor, not a
 *        "not near-identical" one). Same-idea and different-idea cosines overlap
 *        for context-aware embeddings — genuine paraphrases of one proposal can
 *        sit as low as ~0.73 cosine to the medoid, well below where distinct
 *        ideas top out. A high reject band (the original 0.82) silently demoted
 *        valid members to dissent before the LLM ever saw them, collapsing
 *        cluster agreement and dropping/fragmenting good synths. The LLM is the
 *        semantic arbiter for the whole overlap zone; cosine only short-circuits
 *        the unambiguous extremes. Cost stays bounded by the run-level cap.
 *     4. Tally (the synth always contains ONLY the agreed subset — medoid +
 *        auto-accepted + LLM-agreed; auto-rejected / dissenting members are
 *        never kept in the synth, regardless of how coherent the rest is):
 *          ≥80% agree  →  keep the agreed subset; dissenters are outlier noise
 *                          (telemetry only, left unclustered)
 *          50–80%      →  keep the agreed subset; send dissenters through
 *                          existing `refineComponent` to recover any sub-clique
 *                          (e.g. a pro/anti negation split)
 *          <50%        →  drop the cluster (cosine alone wasn't enough signal)
 *
 * Plus a hard run-level cap on LLM calls. When exceeded, the members that were
 * not judged are treated as NOT agreed (left out of the cluster, never
 * accepted on similarity) and `llmCallsCapped: true` is reported in the stats
 * so the admin sees the run was truncated. No result carries `verifiedBy:
 * 'cosine-only'` any more; the union member remains for stored job documents.
 *
 * This module is the bulk-pipeline replacement for the historical Phase 4
 * all-pairs `judgeSemanticEquivalenceCached` call. Reuses the same cache
 * via `judgeSemanticEquivalenceCached`, so verdicts already paid for are
 * still hit.
 */

export interface ClusterCandidate {
	/** Stable identifier for this cluster (e.g. derived from member ids). */
	clusterId: string;
	/** Member statement ids. Must include at least 2 entries to be meaningful. */
	memberIds: string[];
}

export interface ClusterMember {
	id: string;
	text: string;
	embedding: number[];
}

export interface VerifiedCluster {
	clusterId: string;
	memberIds: string[];
	medoidId: string;
	verifiedBy: 'cosine+llm' | 'cosine-only';
	/** Members that were agreed to be equivalent to the medoid. */
	agreedMemberIds: string[];
	/** Members that the medoid-judge rejected (kept for telemetry, not in output). */
	dissentMemberIds: string[];
}

export interface TwoTierJudgeOptions {
	/**
	 * Auto-accept upper band: cosine to medoid at or above this is treated
	 * as equivalent without LLM. Default 0.94 — matches the plan.
	 */
	autoAcceptBand?: number;
	/**
	 * Auto-reject lower band: cosine to medoid below this is treated as
	 * dissent without LLM. Default 0.60 — a "clearly unrelated" floor. Kept
	 * low on purpose: same-idea and different-idea cosines overlap, so a
	 * higher band drops valid paraphrases before the LLM judges them (see the
	 * module doc). Raise it only for a corpus whose within-synth cosine is
	 * known to sit well above it.
	 */
	autoRejectBand?: number;
	/**
	 * Fraction of members that must agree with the medoid to keep the
	 * whole cluster. Default 0.80.
	 */
	keepThreshold?: number;
	/**
	 * Below this fraction, the cluster is discarded entirely. Between
	 * `splitFloor` and `keepThreshold` the cluster is kept-with-split
	 * (dissenters routed through `refineComponent`). Default 0.50.
	 */
	splitFloor?: number;
	/**
	 * Hard cap on LLM judge calls for this run. Default
	 * `min(2000, workingSetSize × 0.2)` — caller should pass the working-
	 * set size if they want the size-scaled cap, otherwise plain 2000.
	 */
	maxLlmCalls?: number;
	/** Forwarded to the cached judge. */
	judgeOptions?: CachedJudgeOptions;
}

export interface TwoTierJudgeResult {
	verifiedClusters: VerifiedCluster[];
	droppedClusters: Array<{ clusterId: string; reason: string }>;
	/**
	 * Clusters that were sent to `refineComponent` for the dissent subset
	 * and yielded extra cliques. Each refined clique becomes its own
	 * VerifiedCluster (verifiedBy='cosine+llm'). Captured separately from
	 * `verifiedClusters` for telemetry; callers should concat both.
	 */
	refinedFromDissent: VerifiedCluster[];
	stats: {
		inputClusterCount: number;
		llmCallsMade: number;
		llmCallsCapped: boolean;
		autoAcceptCount: number;
		autoRejectCount: number;
		grayBandCount: number;
		durationMs: number;
	};
}

// Similarity may nominate a pair and may disqualify it; it never approves one.
// A cosine can never exceed 1, so Infinity means the auto-accept band never
// fires by default: members above the gray band go to the judge too. The option
// stays in the interface so a caller can still pass a value explicitly, but no
// caller in the repository does. (Deliberately not a tuned number.)
const DEFAULT_AUTO_ACCEPT_BAND = Number.POSITIVE_INFINITY;
// Low "clearly unrelated" floor, not a "not near-identical" cutoff. See the
// module doc and `autoRejectBand` option: same-idea / different-idea cosines
// overlap, so a higher band silently drops valid paraphrases before the LLM.
const DEFAULT_AUTO_REJECT_BAND = 0.6;
const DEFAULT_KEEP_THRESHOLD = 0.8;
const DEFAULT_SPLIT_FLOOR = 0.5;
const DEFAULT_MAX_LLM_CALLS = 2000;

/**
 * Pick the medoid: the member whose mean cosine similarity to all other
 * cluster members is highest. Linear in members, no LLM.
 */
export function pickMedoid(memberIds: string[], embeddings: Map<string, number[]>): string {
	if (memberIds.length === 0) return '';
	if (memberIds.length === 1) return memberIds[0];

	let bestId = memberIds[0];
	let bestMean = -Infinity;
	for (const candidateId of memberIds) {
		const candidateVec = embeddings.get(candidateId);
		if (!candidateVec) continue;
		let sum = 0;
		let count = 0;
		for (const otherId of memberIds) {
			if (otherId === candidateId) continue;
			const otherVec = embeddings.get(otherId);
			if (!otherVec) continue;
			sum += cosineSimilarity(candidateVec, otherVec);
			count += 1;
		}
		const mean = count > 0 ? sum / count : 0;
		if (mean > bestMean) {
			bestMean = mean;
			bestId = candidateId;
		}
	}

	return bestId;
}

/**
 * Verify candidate clusters with the two-tier strategy. See module doc.
 */
export async function twoTierJudge(
	candidates: ClusterCandidate[],
	members: Map<string, ClusterMember>,
	options: TwoTierJudgeOptions = {},
): Promise<TwoTierJudgeResult> {
	const startTime = Date.now();
	const autoAccept = options.autoAcceptBand ?? DEFAULT_AUTO_ACCEPT_BAND;
	const autoReject = options.autoRejectBand ?? DEFAULT_AUTO_REJECT_BAND;
	const keepThreshold = options.keepThreshold ?? DEFAULT_KEEP_THRESHOLD;
	const splitFloor = options.splitFloor ?? DEFAULT_SPLIT_FLOOR;
	const maxLlmCalls = options.maxLlmCalls ?? DEFAULT_MAX_LLM_CALLS;

	const embeddings = new Map<string, number[]>();
	const texts = new Map<string, string>();
	members.forEach((m, id) => {
		embeddings.set(id, m.embedding);
		texts.set(id, m.text);
	});

	// Pass 1: classify each member of each cluster as auto-accept / auto-reject /
	// gray, and queue gray-band pairs for the LLM in a single batch.
	interface PerCluster {
		clusterId: string;
		memberIds: string[];
		medoidId: string;
		autoAccepted: string[];
		autoRejected: string[];
		grayPending: Array<{ memberId: string; pair: EquivalencePair }>;
	}

	const perCluster: PerCluster[] = [];
	let autoAcceptCount = 0;
	let autoRejectCount = 0;
	let grayBandCount = 0;

	for (const candidate of candidates) {
		if (candidate.memberIds.length < 2) {
			// Singleton clusters can't be verified or split — drop with reason.
			perCluster.push({
				clusterId: candidate.clusterId,
				memberIds: candidate.memberIds,
				medoidId: candidate.memberIds[0] ?? '',
				autoAccepted: [],
				autoRejected: [],
				grayPending: [],
			});
			continue;
		}

		const medoidId = pickMedoid(candidate.memberIds, embeddings);
		const medoidVec = embeddings.get(medoidId);
		if (!medoidVec) {
			perCluster.push({
				clusterId: candidate.clusterId,
				memberIds: candidate.memberIds,
				medoidId,
				autoAccepted: [],
				autoRejected: candidate.memberIds.filter((id) => id !== medoidId),
				grayPending: [],
			});
			continue;
		}

		const autoAccepted: string[] = [];
		const autoRejected: string[] = [];
		const grayPending: PerCluster['grayPending'] = [];

		for (const memberId of candidate.memberIds) {
			if (memberId === medoidId) continue;
			const memberVec = embeddings.get(memberId);
			if (!memberVec) {
				autoRejected.push(memberId);
				continue;
			}
			const sim = cosineSimilarity(memberVec, medoidVec);
			if (sim >= autoAccept) {
				autoAccepted.push(memberId);
				autoAcceptCount += 1;
			} else if (sim < autoReject) {
				autoRejected.push(memberId);
				autoRejectCount += 1;
			} else {
				const textA = texts.get(medoidId);
				const textB = texts.get(memberId);
				if (!textA || !textB) {
					autoRejected.push(memberId);
					continue;
				}
				grayPending.push({
					memberId,
					pair: {
						pairId: pairKey(medoidId, memberId),
						textA,
						textB,
					},
				});
				grayBandCount += 1;
			}
		}

		perCluster.push({
			clusterId: candidate.clusterId,
			memberIds: candidate.memberIds,
			medoidId,
			autoAccepted,
			autoRejected,
			grayPending,
		});
	}

	// Pass 2: run LLM judge on gray-band pairs, respecting the run-level cap.
	// Pairs after the cap are NOT judged and therefore NOT agreed: they are left
	// out of their cluster (similarity never approves a member).
	let llmCallsMade = 0;
	let llmCallsCapped = false;
	const verdictMap = new Map<string, 'agree' | 'dissent' | 'unjudged'>();

	const allGrayPairs: EquivalencePair[] = [];
	const grayMemberLookup = new Map<string, string>(); // pairId → clusterId
	for (const pc of perCluster) {
		for (const g of pc.grayPending) {
			if (allGrayPairs.length < maxLlmCalls) {
				allGrayPairs.push(g.pair);
				grayMemberLookup.set(g.pair.pairId, pc.clusterId);
			} else {
				verdictMap.set(g.pair.pairId, 'unjudged');
				llmCallsCapped = true;
			}
		}
	}

	if (allGrayPairs.length > 0) {
		const verdicts: EquivalenceResult[] = await judgeSemanticEquivalenceCached(
			allGrayPairs,
			options.judgeOptions,
		);
		llmCallsMade = verdicts.length;
		for (const v of verdicts) {
			verdictMap.set(v.pairId, v.verdict === 'same' ? 'agree' : 'dissent');
		}
	}

	// Pass 3: assemble verified clusters per the keep/split/drop tally.
	const verifiedClusters: VerifiedCluster[] = [];
	const droppedClusters: TwoTierJudgeResult['droppedClusters'] = [];
	const refinedFromDissent: VerifiedCluster[] = [];

	for (const pc of perCluster) {
		if (pc.memberIds.length < 2) {
			droppedClusters.push({ clusterId: pc.clusterId, reason: 'singleton' });
			continue;
		}

		// Resolve gray-pending verdicts into agreed/dissent buckets.
		const verifiedBy = 'cosine+llm' as const;
		const llmAgreed: string[] = [];
		const llmDissented: string[] = [];
		for (const g of pc.grayPending) {
			const verdict = verdictMap.get(g.pair.pairId);
			if (verdict === 'unjudged') {
				// Cap reached: not agreed, and not dissent either (no verdict to
				// refine from). Simply left out; counted in the denominator.
				continue;
			} else if (verdict === 'agree') {
				llmAgreed.push(g.memberId);
			} else {
				llmDissented.push(g.memberId);
			}
		}

		const agreedMemberIds = [pc.medoidId, ...pc.autoAccepted, ...llmAgreed];
		const dissentMemberIds = [...pc.autoRejected, ...llmDissented];

		const total = pc.memberIds.length;
		const agreeFrac = agreedMemberIds.length / total;

		if (agreeFrac >= splitFloor) {
			// Keep the AGREED subset only — never the members the cosine band
			// auto-rejected or the LLM judged "different". This holds for BOTH
			// the high-agreement tier (≥keepThreshold) and the borderline tier
			// (splitFloor ≤ frac < keepThreshold): the synth must contain only
			// members equivalent to the medoid. Previously the high-agreement
			// branch kept the FULL `memberIds`, which absorbed off-topic
			// outliers into otherwise-coherent synths (precision bug). When
			// every member agrees (the tight-corpus case) agreedMemberIds ===
			// memberIds, so genuinely coherent clusters are unchanged.
			verifiedClusters.push({
				clusterId: pc.clusterId,
				memberIds: agreedMemberIds,
				medoidId: pc.medoidId,
				verifiedBy,
				agreedMemberIds,
				dissentMemberIds,
			});

			// In the borderline tier the dissenters are sent through
			// complete-linkage refinement to see if a coherent opposing
			// sub-clique survives (e.g. a pro/anti negation split). In the
			// high-agreement tier the few dissenters are treated as outlier
			// noise — recorded as telemetry, not re-clustered. Either way they
			// are excluded from this synth.
			const refineDissent = agreeFrac < keepThreshold;
			if (refineDissent && dissentMemberIds.length >= 2) {
				try {
					const refined = await refineComponent(
						{
							memberIds: dissentMemberIds,
							texts,
							verdicts: new Map(),
						},
						(pairs) => judgeSemanticEquivalenceCached(pairs, options.judgeOptions),
					);
					llmCallsMade += refined.newVerdicts.length;
					for (const clique of refined.cliques) {
						const cliqueMedoid = pickMedoid(clique, embeddings);
						refinedFromDissent.push({
							clusterId: `${pc.clusterId}__split_${refinedFromDissent.length}`,
							memberIds: clique,
							medoidId: cliqueMedoid,
							verifiedBy: 'cosine+llm',
							agreedMemberIds: clique,
							dissentMemberIds: [],
						});
					}
				} catch (error) {
					logger.warn('twoTierJudge refineComponent failed; dropping dissent split', {
						clusterId: pc.clusterId,
						error: error instanceof Error ? error.message : String(error),
					});
				}
			}
		} else {
			droppedClusters.push({
				clusterId: pc.clusterId,
				reason: `agreeFrac=${agreeFrac.toFixed(2)} below splitFloor=${splitFloor}`,
			});
		}
	}

	const stats = {
		inputClusterCount: candidates.length,
		llmCallsMade,
		llmCallsCapped,
		autoAcceptCount,
		autoRejectCount,
		grayBandCount,
		durationMs: Date.now() - startTime,
	};
	logger.info('twoTierJudge.complete', {
		...stats,
		verifiedCount: verifiedClusters.length,
		droppedCount: droppedClusters.length,
		refinedFromDissentCount: refinedFromDissent.length,
	});

	return {
		verifiedClusters,
		droppedClusters,
		refinedFromDissent,
		stats,
	};
}
