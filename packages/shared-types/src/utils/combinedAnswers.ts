import type { Statement } from '../models/statement/StatementTypes';
import { isTheme } from './otherIdeas';

/**
 * original id -> the combined answer that stands in for it. A theme only groups
 * different answers, so it stands in for none of them; a hidden combined answer
 * gives its originals back.
 */
export function combinedAnswerByOriginal(children: readonly Statement[]): Map<string, string> {
	const owners = new Map<string, string>();
	for (const child of children) {
		if (!child.isCluster || child.hide || isTheme(child)) continue;
		for (const originalId of child.integratedOptions ?? []) {
			if (originalId !== child.statementId && !owners.has(originalId)) {
				owners.set(originalId, child.statementId);
			}
		}
	}

	return owners;
}

/** The combined answer a vote for `answerId` now counts for, or the answer itself. */
export function resolveVotedAnswer(answerId: string, owners: ReadonlyMap<string, string>): string {
	const seen = new Set<string>();
	let current = answerId;
	for (let next = owners.get(current); next && !seen.has(next); next = owners.get(current)) {
		seen.add(next);
		current = next;
	}

	return current;
}

/**
 * Votes with the originals' votes added to the combined answer that stands in
 * for them. Nobody is counted twice: a person holds one vote per question.
 */
export function foldVotes(
	votesById: Readonly<Record<string, number>>,
	owners: ReadonlyMap<string, string>,
): Record<string, number> {
	const votes: Record<string, number> = {};
	for (const [answerId, count] of Object.entries(votesById)) {
		const target = resolveVotedAnswer(answerId, owners);
		votes[target] = (votes[target] ?? 0) + (count || 0);
	}

	return votes;
}
