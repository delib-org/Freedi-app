/**
 * Opposed-evaluator measurement for a synthesis group.
 *
 * "Same proposal" means no reasonable participant would support one statement
 * and oppose the other. A participant who rated two members of ONE group with
 * opposite signs is therefore direct evidence against the group. This module
 * only MEASURES that; it never changes the consensus score, the vote rule or
 * the group's membership.
 *
 * Pure (no Firestore) so the recompute and the one-off report script share it.
 * No user ids leave this function: only counts and member-id pairs.
 */

/** A member evaluation counts as support above +T and as opposition below -T. */
export const OPPOSED_EVALUATION_THRESHOLD = 0.5;

/** Only the most frequent member pairs are stored on the cluster document. */
export const OPPOSED_PAIRS_CAP = 10;

export interface OpposedPair {
	a: string;
	b: string;
	count: number;
}

export interface OpposedEvaluatorsSummary {
	/** Participants who supported one member (> +T) and opposed another (< -T). */
	count: number;
	/** Participants who evaluated at least two members (the denominator). */
	evaluatorsWithTwoOrMoreMemberVotes: number;
	/** The most frequent opposed member pairs (a < b), at most OPPOSED_PAIRS_CAP. */
	pairs: OpposedPair[];
}

/** The slice of an Evaluation this needs (structurally compatible with it). */
export interface MemberEvaluation {
	evaluatorId?: string;
	statementId: string;
	evaluation: number;
}

function pairKey(a: string, b: string): string {
	return a < b ? `${a}\u0000${b}` : `${b}\u0000${a}`;
}

export function computeOpposedEvaluators(
	evaluations: MemberEvaluation[],
	memberIds: string[],
	threshold: number = OPPOSED_EVALUATION_THRESHOLD,
): OpposedEvaluatorsSummary {
	const members = new Set(memberIds);
	// evaluator -> (member -> value); an evaluator holds one value per member.
	const byEvaluator = new Map<string, Map<string, number>>();
	for (const e of evaluations) {
		if (!e.evaluatorId || !members.has(e.statementId)) continue;
		if (typeof e.evaluation !== 'number' || Number.isNaN(e.evaluation)) continue;
		const bucket = byEvaluator.get(e.evaluatorId) ?? new Map<string, number>();
		bucket.set(e.statementId, e.evaluation);
		byEvaluator.set(e.evaluatorId, bucket);
	}

	let evaluatorsWithTwoOrMoreMemberVotes = 0;
	let count = 0;
	const pairCounts = new Map<string, OpposedPair>();

	for (const votes of byEvaluator.values()) {
		if (votes.size < 2) continue;
		evaluatorsWithTwoOrMoreMemberVotes += 1;

		const supported: string[] = [];
		const opposed: string[] = [];
		for (const [memberId, value] of votes) {
			if (value > threshold) supported.push(memberId);
			else if (value < -threshold) opposed.push(memberId);
		}
		if (supported.length === 0 || opposed.length === 0) continue;

		count += 1;
		for (const s of supported) {
			for (const o of opposed) {
				const key = pairKey(s, o);
				const existing = pairCounts.get(key);
				if (existing) existing.count += 1;
				else pairCounts.set(key, { a: s < o ? s : o, b: s < o ? o : s, count: 1 });
			}
		}
	}

	const pairs = [...pairCounts.values()]
		.sort((x, y) => y.count - x.count || x.a.localeCompare(y.a) || x.b.localeCompare(y.b))
		.slice(0, OPPOSED_PAIRS_CAP);

	return { count, evaluatorsWithTwoOrMoreMemberVotes, pairs };
}
