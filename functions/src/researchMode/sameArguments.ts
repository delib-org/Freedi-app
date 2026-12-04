/**
 * Which arguments make the same point, by the synthesis method: embeddings
 * propose, the equivalence judge decides, similarity alone never joins. Unlike
 * synthesis, nothing is written, merged or hidden; they are counted together.
 */
import { cosineSimilarity } from '@freedi/evidence';
import type { Statement } from '@freedi/shared-types';
import { embeddingService } from '../services/embedding-service';
import type { EquivalenceVerdict } from '../services/semantic-equivalence-service';
import { judgeSemanticEquivalenceCached } from '../services/verdict-cache-service';
import { pairKey, refineComponent } from '../synthesis/completeLinkage';
import { kindOf } from './scoreTree';

/** The small model misses true pairs in Hebrew. */
const EMBEDDING_MODEL = 'text-embedding-3-large';
const CANDIDATE_FLOOR = 0.45;
const MAX_CANDIDATES = 10;
/** Every two in a group must agree, so an admin's separation always holds. */
const UNANIMOUS = 1;

function areSame(a: Statement, b: Statement): boolean {
	const [inA, inB] = [a.researchValidity, b.researchValidity];
	const isSeparated =
		inA?.separatedFrom?.includes(b.statementId) === true ||
		inB?.separatedFrom?.includes(a.statementId) === true;
	const isJudgedSame =
		inA?.sameAs?.includes(b.statementId) === true || inB?.sameAs?.includes(a.statementId) === true;

	return isJudgedSame && !isSeparated && kindOf(a) === kindOf(b);
}

/** Arguments on the same parent, or on one counted together with it. */
export function siblingsOf(argument: Statement, live: readonly Statement[]): Statement[] {
	const parentGroup = live.find(({ statementId }) => statementId === argument.parentId)
		?.researchValidity?.groupId;
	const parents = new Set([argument.parentId]);
	for (const { statementId, researchValidity } of live) {
		if (parentGroup !== undefined && researchValidity?.groupId === parentGroup) {
			parents.add(statementId);
		}
	}

	return live.filter(
		({ statementId, parentId }) => statementId !== argument.statementId && parents.has(parentId),
	);
}

/**
 * The siblings that make the same point.
 * @throws when the embeddings fail; a pair the judge fails on is not the same.
 */
export async function findSame(
	argument: Statement,
	siblings: readonly Statement[],
): Promise<string[]> {
	if (siblings.length === 0) return [];

	const [own, ...others] = await embeddingService.generateBatchEmbeddings(
		[argument, ...siblings].map(({ statement }) => statement),
		undefined,
		undefined,
		{ model: EMBEDDING_MODEL, skipBrief: true },
	);
	const candidates = siblings
		.map((sibling, index) => ({
			sibling,
			similarity: cosineSimilarity(own.embedding, others[index].embedding),
		}))
		.filter(({ similarity }) => similarity >= CANDIDATE_FLOOR)
		.sort((a, b) => b.similarity - a.similarity)
		.slice(0, MAX_CANDIDATES);
	const verdicts = await judgeSemanticEquivalenceCached(
		candidates.map(({ sibling }) => ({
			pairId: sibling.statementId,
			textA: sibling.statement,
			textB: argument.statement,
		})),
	);

	return verdicts.filter(({ verdict }) => verdict === 'same').map(({ pairId }) => pairId);
}

async function groupsAmong(siblings: readonly Statement[]): Promise<string[][]> {
	const verdicts = new Map<string, EquivalenceVerdict>();
	const inAPair = new Set<string>();
	siblings.forEach((a, index) => {
		for (const b of siblings.slice(index + 1)) {
			const same = areSame(a, b);
			verdicts.set(pairKey(a.statementId, b.statementId), same ? 'same' : 'different');
			if (same) [a, b].forEach(({ statementId }) => inAPair.add(statementId));
		}
	});
	if (inAPair.size === 0) return [];

	// Every verdict is known, so nothing is left to ask
	const { cliques } = await refineComponent(
		{
			memberIds: siblings.map(({ statementId }) => statementId).filter((id) => inAPair.has(id)),
			texts: new Map(),
			verdicts,
			quorumFraction: UNANIMOUS,
		},
		async () => [],
	);

	return cliques;
}

/** For each argument in a group, the group's id: its oldest argument. */
export async function groupArguments(
	wordingId: string,
	liveArguments: readonly Statement[],
): Promise<Map<string, string>> {
	const groups = new Map<string, string>();
	const ordered = [...liveArguments].sort(
		(a, b) => a.createdAt - b.createdAt || (a.statementId < b.statementId ? -1 : 1),
	);
	const queue: string[][] = [[wordingId]];
	for (let parents = queue.shift(); parents !== undefined; parents = queue.shift()) {
		const under = parents;
		const siblings = ordered.filter(({ parentId }) => under.includes(parentId));
		const found = await groupsAmong(siblings);
		for (const members of found) {
			const oldest = siblings.find(({ statementId }) => members.includes(statementId));
			for (const id of members) groups.set(id, oldest?.statementId ?? id);
			queue.push(members);
		}
		for (const { statementId } of siblings) {
			if (!groups.has(statementId)) queue.push([statementId]);
		}
	}

	return groups;
}
