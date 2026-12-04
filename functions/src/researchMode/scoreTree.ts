/** Pure: from the stored statements and votes of one wording to its scores. */
import {
	BETA_EVIDENCE_VERSION,
	DEFAULT_BETA_EVIDENCE_CONFIG,
	mergeSame,
	posterior,
	scoreWording,
	stands,
	type BetaArgument,
	type BetaEvidenceConfig,
	type ExaminedArgument,
} from '@freedi/evidence';
import {
	EvidenceRelation,
	isResearchArgument,
	type ResearchScore,
	type ResearchValidity,
	type Statement,
} from '@freedi/shared-types';
import { relationOf } from './argumentScorer';

export interface StoredVote {
	statementId: string;
	evaluatorId: string;
	evaluation: number;
	source?: string;
	/** Cast in Research Mode, by a real account. */
	isResearcher?: boolean;
}

export interface StoredVotes {
	/** Of the wording: whether people want it. Never enters corroboration. */
	evaluations: readonly StoredVote[];
	/** Of arguments: whether they are valid. */
	examinations: readonly StoredVote[];
}

export interface TreeScores {
	score: ResearchScore;
	validities: Map<string, ResearchValidity>;
}

export function kindOf(argument: Statement): BetaArgument['kind'] {
	const relation = argument.relation ?? relationOf(argument.dialecticType);

	return relation === EvidenceRelation.falsify ? 'critique' : 'strengthen';
}

export function configFor(weight: number): BetaEvidenceConfig {
	return { ...DEFAULT_BETA_EVIDENCE_CONFIG, weight };
}

/** Arguments below the wording. A deleted one takes everything under it along. */
export function argumentsBelow(wordingId: string, statements: readonly Statement[]): Statement[] {
	const byParent = new Map<string, Statement[]>();
	for (const statement of statements) {
		if (!isResearchArgument(statement) || statement.hide === true) continue;
		byParent.set(statement.parentId, [...(byParent.get(statement.parentId) ?? []), statement]);
	}

	const found: Statement[] = [];
	const seen = new Set<string>([wordingId]);
	const queue = [wordingId];
	for (let id = queue.shift(); id !== undefined; id = queue.shift()) {
		for (const child of byParent.get(id) ?? []) {
			if (seen.has(child.statementId)) continue;
			seen.add(child.statementId);
			found.push(child);
			queue.push(child.statementId);
		}
	}

	return found;
}

export function scoreTree(
	wordingId: string,
	liveArguments: readonly Statement[],
	{ evaluations: wordingVotes, examinations }: StoredVotes,
	weight: number,
	groups: ReadonlyMap<string, string> = new Map(),
): TreeScores {
	const cfg = configFor(weight);
	const examined = new Map<string, ExaminedArgument>();

	for (const argument of liveArguments) {
		const { statementId, creatorId, researchValidity } = argument;
		examined.set(statementId, {
			id: statementId,
			authorId: creatorId,
			kind: kindOf(argument),
			votes: examinations
				.filter((vote) => vote.statementId === statementId)
				.map(({ evaluatorId, evaluation }) => ({ voterId: evaluatorId, value: evaluation })),
			force: researchValidity?.force,
			severity: researchValidity?.severity,
			groupId: groups.get(statementId),
			children: [],
		});
	}

	const top: ExaminedArgument[] = [];
	for (const argument of liveArguments) {
		const node = examined.get(argument.statementId);
		if (!node) continue;
		const siblings =
			argument.parentId === wordingId ? top : examined.get(argument.parentId)?.children;
		siblings?.push(node);
	}

	const nodeOf = new Map<string, BetaArgument>();
	const roots = mergeSame(top, nodeOf);
	const validities = new Map<string, ResearchValidity>();
	for (const argument of liveArguments) {
		const node = nodeOf.get(argument.statementId);
		if (!node) continue;
		const { force, severity, sameAs, separatedFrom } = argument.researchValidity ?? {};
		const groupId = groups.get(argument.statementId);
		validities.set(argument.statementId, {
			...posterior(node, cfg),
			stands: stands(node, cfg),
			...(force !== undefined && { force }),
			...(severity !== undefined && { severity }),
			...(sameAs !== undefined && { sameAs }),
			...(separatedFrom !== undefined && { separatedFrom }),
			...(groupId !== undefined && { groupId }),
			modelVersion: BETA_EVIDENCE_VERSION,
		});
	}

	const evaluations = wordingVotes
		.filter(
			(vote) =>
				vote.statementId === wordingId &&
				vote.source === 'sign' &&
				// Others may be visitors without an account, who can be any number
				vote.isResearcher === true,
		)
		.map(({ evaluation }) => evaluation);

	return {
		score: scoreWording({ kind: 'wording', children: roots }, evaluations, cfg),
		validities,
	};
}
