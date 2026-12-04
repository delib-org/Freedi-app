/** Pure: from the stored statements and votes of one wording to its scores. */
import {
	BETA_EVIDENCE_VERSION,
	DEFAULT_BETA_EVIDENCE_CONFIG,
	posterior,
	scoreWording,
	stands,
	type BetaArgument,
	type BetaEvidenceConfig,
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
): TreeScores {
	const cfg = configFor(weight);
	const nodes = new Map<string, BetaArgument>();

	for (const argument of liveArguments) {
		const counted = examinations.filter(
			(vote) =>
				vote.statementId === argument.statementId &&
				// A claim is not tested by its author.
				vote.evaluatorId !== argument.creatorId,
		);
		const relation = argument.relation ?? relationOf(argument.dialecticType);
		nodes.set(argument.statementId, {
			kind: relation === EvidenceRelation.falsify ? 'critique' : 'strengthen',
			endorsements: counted.filter(({ evaluation }) => evaluation > 0).length,
			rejections: counted.filter(({ evaluation }) => evaluation < 0).length,
			force: argument.researchValidity?.force,
			severity: argument.researchValidity?.severity,
			children: [],
		});
	}

	const roots: BetaArgument[] = [];
	for (const argument of liveArguments) {
		const node = nodes.get(argument.statementId);
		if (!node) continue;
		const siblings =
			argument.parentId === wordingId ? roots : nodes.get(argument.parentId)?.children;
		siblings?.push(node);
	}

	const validities = new Map<string, ResearchValidity>();
	for (const argument of liveArguments) {
		const node = nodes.get(argument.statementId);
		if (!node) continue;
		const { force, severity } = argument.researchValidity ?? {};
		validities.set(argument.statementId, {
			...posterior(node, cfg),
			stands: stands(node, cfg),
			...(force !== undefined && { force }),
			...(severity !== undefined && { severity }),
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
