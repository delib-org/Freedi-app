import type { MechanismCard } from '@freedi/simulation-model';
import { runModelStep } from './askModel';
import { CLASSIFY_SYSTEM, buildClassifyInput } from './prompts';
import { parseJsonObject, requiredText } from './sanitize';
import type { AskModel } from './types';

/**
 * Step A: which mechanism card, if any, is this proposal, and how was it
 * understood. One call on the fast tier. No arithmetic happens here.
 */

const CLASSIFY_MAX_TOKENS = 200;
export const RESTATEMENT_MAX_LENGTH = 160;

export interface Classification {
	/** A card of the lesson's pack, or `null`. An id the pack does not have is `null`. */
	cardId: string | null;
	restatement: string;
}

/** Exported for tests: the model's raw answer, checked against the pack's card ids. */
export function readClassification(raw: string, cards: readonly MechanismCard[]): Classification {
	const answer = parseJsonObject(raw);
	const known = cards.some((card) => card.id === answer.cardId);

	return {
		cardId: known ? (answer.cardId as string) : null,
		restatement: requiredText(answer.restatement, 'restatement', RESTATEMENT_MAX_LENGTH),
	};
}

export interface ClassifyInput {
	question: string;
	text: string;
	/** The lesson's cards; empty when it has no pack. */
	cards: readonly MechanismCard[];
	timeoutMs: number;
}

export function classifyProposal(ask: AskModel, input: ClassifyInput): Promise<Classification> {
	return runModelStep(ask, {
		name: 'classify',
		prompt: {
			tier: 'fast',
			system: CLASSIFY_SYSTEM,
			user: buildClassifyInput(input.question, input.text, input.cards),
			maxTokens: CLASSIFY_MAX_TOKENS,
		},
		timeoutMs: input.timeoutMs,
		read: (raw) => readClassification(raw, input.cards),
	});
}
