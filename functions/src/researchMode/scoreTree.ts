/** Pure: from the stored statements and votes of one wording to its scores. */
import {
	BETA_EVIDENCE_VERSION,
	countPending,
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
	CARRIED_SEVERITY,
	EvidenceRelation,
	isPartBlocking,
	isPartNeeded,
	isResearchPart,
	isScoredArgument,
	ResearchLink,
	type PremiseStanding,
	type ResearchFacet,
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
	/** Another question than whether it is valid. */
	facet?: ResearchFacet;
	wordingId?: string;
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

/** Arguments below a wording, or a part of one. A deleted one takes everything under it along. */
export function argumentsBelow(wordingId: string, statements: readonly Statement[]): Statement[] {
	const byParent = new Map<string, Statement[]>();
	for (const statement of statements) {
		if (!isScoredArgument(statement) || statement.hide === true) continue;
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

/** A wording's live premises and consequences, each followed by what is below it. */
export function partsWithBelow(wordingId: string, statements: readonly Statement[]): Statement[] {
	const unique = [...new Map(statements.map((each) => [each.statementId, each])).values()];

	return unique
		.filter(
			(part) =>
				isResearchPart(part) &&
				part.hide !== true &&
				part.researchPartOf?.includes(wordingId) === true,
		)
		.flatMap((part) => [part, ...argumentsBelow(part.statementId, unique)]);
}

function withoutAuthor(votes: readonly StoredVote[], { creatorId }: Statement): StoredVote[] {
	return votes.filter(({ evaluatorId }) => evaluatorId !== creatorId);
}

/** What people answered about a premise of this wording. */
function standingOf(
	wordingId: string,
	part: Statement,
	examinations: readonly StoredVote[],
	standsNow: number,
): PremiseStanding {
	const own = withoutAuthor(
		examinations.filter(({ statementId }) => statementId === part.statementId),
		part,
	);
	const against = own.filter(
		({ facet, wordingId: forWording }) => facet === 'notNeeded' && forWording === wordingId,
	);
	const others = own.filter(
		({ facet, evaluation, evaluatorId }) =>
			facet === undefined &&
			evaluation !== 0 &&
			!against.some((vote) => vote.evaluatorId === evaluatorId),
	);

	return { stands: standsNow, judged: others.length, notNeeded: against.length };
}

/**
 * The critic of an old critique says that the new text answers it: one vote
 * that it does not apply. Not under their own id, as authors do not vote.
 */
function criticsWord({ creatorId }: Statement): { voterId: string; value: number } {
	return { voterId: `critic--${creatorId}`, value: -1 };
}

/**
 * `parts`: premises and consequences with what is below them. They move no
 * number of the wording. A refuted premise blocks it; an unexamined one waits.
 */
export function scoreTree(
	wordingId: string,
	liveArguments: readonly Statement[],
	{ evaluations: wordingVotes, examinations }: StoredVotes,
	weight: number,
	groups: ReadonlyMap<string, string> = new Map(),
	parts: readonly Statement[] = [],
): TreeScores {
	const cfg = configFor(weight);
	const examined = new Map<string, ExaminedArgument>();

	const everything = [...liveArguments, ...parts];
	for (const argument of everything) {
		const { statementId, creatorId, researchValidity } = argument;
		const severity = researchValidity?.severity;
		examined.set(statementId, {
			id: statementId,
			authorId: creatorId,
			kind: kindOf(argument),
			votes: examinations
				.filter((vote) => vote.statementId === statementId && vote.facet === undefined)
				.map(({ evaluatorId, evaluation }) => ({ voterId: evaluatorId, value: evaluation }))
				.concat(argument.researchIsAnswered ? [criticsWord(argument)] : []),
			force: researchValidity?.force,
			severity:
				severity !== undefined && argument.researchCarriedFrom
					? severity * CARRIED_SEVERITY
					: severity,
			groupId: groups.get(statementId),
			children: [],
		});
	}

	const top: ExaminedArgument[] = [];
	for (const argument of everything) {
		const node = examined.get(argument.statementId);
		if (!node || isResearchPart(argument)) continue;
		const siblings =
			argument.parentId === wordingId ? top : examined.get(argument.parentId)?.children;
		siblings?.push(node);
	}

	const nodeOf = new Map<string, BetaArgument>();
	const roots = mergeSame(top, nodeOf);
	const partNodes = parts.filter(isResearchPart).flatMap((part) => {
		const node = examined.get(part.statementId);

		return node ? mergeSame([node], nodeOf).map((merged) => ({ part, node: merged })) : [];
	});
	const validities = new Map<string, ResearchValidity>();
	for (const argument of everything) {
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

	const premises = partNodes
		.filter(({ part }) => part.researchLink === ResearchLink.premise)
		.map(({ part, node }) => ({
			part,
			node,
			standing: standingOf(wordingId, part, examinations, stands(node, cfg)),
		}))
		.filter(({ standing }) => isPartNeeded(standing));
	const pendingParts = premises.map(({ node, standing }) =>
		countPending({
			kind: 'wording',
			children: [{ ...node, isExamined: node.isExamined || standing.notNeeded > 0 }],
		}),
	);
	const blockedBy = premises
		.filter(({ standing }) => isPartBlocking(standing))
		.map(({ part }) => part.statementId);
	const score = scoreWording({ kind: 'wording', children: roots }, evaluations, cfg);

	return {
		score: {
			...score,
			pendingCount: score.pendingCount + pendingParts.reduce((sum, count) => sum + count, 0),
			...(blockedBy.length > 0 && { blockedBy }),
		},
		validities,
	};
}
