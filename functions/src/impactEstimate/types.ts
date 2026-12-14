import type { ImpactEstimate, ImpactModelGap } from '@freedi/shared-types';
import type { LanguageVerdict } from '../fn_profanityChecker';

/**
 * The impact-estimate pipeline's own types (product spec section 2). What is
 * stored is the contract in @freedi/shared-types (`ImpactEstimate`); these are
 * the seams the pipeline is built and tested through.
 */

/** `fast`: classification. `heavy`: writing a hypothesis. */
export type ModelTier = 'fast' | 'heavy';

export interface ModelPrompt {
	tier: ModelTier;
	system: string;
	user: string;
	/** The visible answer's budget, in tokens. */
	maxTokens: number;
}

/** One call to a language model that answers with JSON text. May throw. */
export type AskModel = (prompt: ModelPrompt) => Promise<string>;

export interface PipelineTimeouts {
	classifyMs: number;
	hypothesizeMs: number;
	overallMs: number;
}

export interface PipelineDeps {
	ask: AskModel;
	/** The language check; never throws (see checkLanguage). */
	detect: (text: string) => Promise<LanguageVerdict>;
	now?: () => number;
	timeouts?: Partial<PipelineTimeouts>;
}

export interface PipelineInput {
	/** The question the class is answering. */
	question: string;
	/** The proposal's current text: a child's words, never logged. */
	text: string;
	/** The lesson's model pack, `null` when it has none (or one this build does not know). */
	packId: string | null;
}

/** Everything a `ready` estimate carries beyond the request's own fields. */
export type ReadyEstimateFields = Required<
	Pick<
		ImpactEstimate,
		| 'kind'
		| 'packId'
		| 'modelVersion'
		| 'cardId'
		| 'restatement'
		| 'linePersonal'
		| 'lineCollective'
		| 'personal'
		| 'collective'
		| 'whoPays'
		| 'mainAssumption'
		| 'gaps'
		| 'disputed'
	>
> &
	Pick<ImpactEstimate, 'reasoning'>;

/** What the missing-mechanisms log needs from the pipeline (the worker adds the lesson). */
export type ReachedHypothesis = Pick<ImpactModelGap, 'packId' | 'cardId'>;

export interface PipelineOutcome {
	/** `null`: the estimate failed (a timeout, a broken answer, refused words). */
	estimate: ReadyEstimateFields | null;
	/** Set when no mechanism card could compute the proposal, whether or not a hypothesis came back. */
	reachedHypothesis: ReachedHypothesis | null;
	/** Why it failed, for the log: a short code, never text. */
	failure?: string;
}

/** A model answer that is not the JSON shape asked for. */
export class ModelAnswerError extends Error {
	constructor(message: string) {
		super(message);
		this.name = 'ModelAnswerError';
	}
}

export class EstimateTimeoutError extends Error {
	constructor(step: string) {
		super(`Impact estimate timed out at ${step}`);
		this.name = 'EstimateTimeoutError';
	}
}
