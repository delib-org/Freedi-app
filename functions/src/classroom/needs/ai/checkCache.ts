import { createHash } from 'crypto';
import type { ReasoningEffort } from '../../../config/openai-chat';
import { hashableText } from './studentText';

/** needId → degree 0..1. This check writes only 0 or 1. */
export type Coverage = Record<string, number>;

/**
 * The same text must get the same answer, and the model has no setting for that.
 * The caller scopes the store to one game.
 */
export interface ProposalCheckCache {
	get(key: string): Promise<Coverage | null>;
	set(key: string, coverage: Coverage): Promise<void>;
}

export interface CheckKeyParts {
	proposalText: string;
	/** Changes whenever the text or the set of needs changes. */
	needsVersion: number;
	model: string;
	effort: ReasoningEffort;
	votes: number;
	promptVersion: string;
}

const HASH_ALGORITHM = 'sha256';

/** Stable hash of the meaning-bearing text of a proposal. */
export function hashProposalText(text: string): string {
	return sha256(hashableText(text));
}

/** Everything that may change the answer is in the key. */
export function buildCheckCacheKey(parts: CheckKeyParts): string {
	const { proposalText, needsVersion, model, effort, votes, promptVersion } = parts;

	return sha256(
		JSON.stringify([
			hashProposalText(proposalText),
			needsVersion,
			model,
			effort,
			votes,
			promptVersion,
		]),
	);
}

function sha256(value: string): string {
	return createHash(HASH_ALGORITHM).update(value, 'utf8').digest('hex');
}
