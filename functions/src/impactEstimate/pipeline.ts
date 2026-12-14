import { getPack, isComputableCard } from '@freedi/simulation-model';
import type { MechanismCard, ModelPack } from '@freedi/simulation-model';
import { withTimeout } from './askModel';
import { buildModelEstimate } from './buildModelEstimate';
import { classifyProposal } from './classify';
import { buildHypothesisEstimate, draftTexts, hypothesizeProposal } from './hypothesize';
import type {
	PipelineDeps,
	PipelineInput,
	PipelineOutcome,
	PipelineTimeouts,
	ReachedHypothesis,
	ReadyEstimateFields,
} from './types';

/**
 * The impact estimate of one proposal (product spec section 2):
 * A. classify: which mechanism card, and how the proposal was understood;
 * B. compute: a card with formulas gives a model estimate, by plain code;
 * C. hypothesize: otherwise a language model writes a labelled guess.
 *
 * Never throws: a timeout, a broken answer or refused words end as
 * `estimate: null`, which the worker stores as `failed` and nothing else.
 */

export const DEFAULT_TIMEOUTS: PipelineTimeouts = {
	classifyMs: 8_000,
	hypothesizeMs: 20_000,
	overallMs: 40_000,
};

class RefusedWordsError extends Error {
	constructor() {
		super('The estimate text was refused by the language check');
		this.name = 'RefusedWordsError';
	}
}

/** What the steps have learned so far; survives a timeout of the whole run. */
interface Progress {
	reachedHypothesis: ReachedHypothesis | null;
}

function cardOf(pack: ModelPack | undefined, cardId: string | null): MechanismCard | undefined {
	return cardId === null ? undefined : pack?.cards.find((card) => card.id === cardId);
}

/** A restatement the language check refuses is replaced by the card's own name. */
async function safeRestatement(
	restatement: string,
	card: MechanismCard,
	deps: PipelineDeps,
): Promise<string> {
	return (await deps.detect(restatement)) === 'offensive' ? card.name : restatement;
}

async function runSteps(
	input: PipelineInput,
	deps: PipelineDeps,
	timeouts: PipelineTimeouts,
	progress: Progress,
): Promise<ReadyEstimateFields> {
	const pack = input.packId === null ? undefined : getPack(input.packId);
	const { cardId, restatement } = await classifyProposal(deps.ask, {
		question: input.question,
		text: input.text,
		cards: pack?.cards ?? [],
		timeoutMs: timeouts.classifyMs,
	});
	const card = cardOf(pack, cardId);
	if (pack && card && isComputableCard(card)) {
		return buildModelEstimate(pack, card, await safeRestatement(restatement, card, deps));
	}

	progress.reachedHypothesis = { packId: pack?.id ?? null, cardId: card?.id ?? null };
	const draft = await hypothesizeProposal(deps.ask, {
		question: input.question,
		text: input.text,
		card,
		timeoutMs: timeouts.hypothesizeMs,
	});
	const written = [restatement, ...draftTexts(draft)].join('\n');
	if ((await deps.detect(written)) === 'offensive') throw new RefusedWordsError();

	return buildHypothesisEstimate(draft, { pack, card, restatement });
}

export async function runEstimatePipeline(
	input: PipelineInput,
	deps: PipelineDeps,
): Promise<PipelineOutcome> {
	const timeouts = { ...DEFAULT_TIMEOUTS, ...deps.timeouts };
	const progress: Progress = { reachedHypothesis: null };
	try {
		const estimate = await withTimeout(
			runSteps(input, deps, timeouts, progress),
			timeouts.overallMs,
			'pipeline',
		);

		return { estimate, reachedHypothesis: progress.reachedHypothesis };
	} catch (error) {
		// The error's name only: a model's message may quote the proposal.
		return {
			estimate: null,
			reachedHypothesis: progress.reachedHypothesis,
			failure: error instanceof Error ? error.name : 'UnknownError',
		};
	}
}
