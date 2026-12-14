import { IMPACT_LINE_SENTENCE_MAX } from '@freedi/shared-types';
import type { ImpactEstimatePayer } from '@freedi/shared-types';
import type { MechanismCard, ModelPack } from '@freedi/simulation-model';
import { runModelStep } from './askModel';
import { HYPOTHESIS_SYSTEM, buildHypothesisInput } from './prompts';
import {
	clampText,
	cleanText,
	parseJsonObject,
	requiredText,
	textList,
	withoutAssumptionLabel,
} from './sanitize';
import { ModelAnswerError } from './types';
import type { AskModel, ReadyEstimateFields } from './types';

/**
 * Step C: a hypothesis, when no mechanism card can compute the proposal. One
 * call on the heavy tier; the answer is checked and cleaned in code, because
 * a rule the prompt asks for is only a rule once the code enforces it.
 */

const HYPOTHESIS_MAX_TOKENS = 1200;
const MAX_SENTENCES = 3;
const MAX_PAYERS = 3;
const MAX_GAPS = 3;
const MAX_EVIDENCE = 2;
const SENTENCE_MAX_LENGTH = 200;
const PAYER_NAME_MAX_LENGTH = 60;
const REASONING_MAX_LENGTH = 500;

/** What the model wrote, cleaned: no pack titles yet. */
export interface HypothesisDraft {
	linePersonal: string;
	lineCollective: string;
	stateOnly: boolean;
	personal: string[];
	collective: string[];
	whoPays: ImpactEstimatePayer[];
	reasoning: string;
	mainAssumption: string;
	gaps: string[];
	disputed: boolean;
}

function readPayers(value: unknown): ImpactEstimatePayer[] {
	if (!Array.isArray(value)) throw new ModelAnswerError('"whoPays" is not a list');

	return value
		.filter((row): row is Record<string, unknown> => typeof row === 'object' && row !== null)
		.map((row) => ({
			who: typeof row.who === 'string' ? clampText(cleanText(row.who), PAYER_NAME_MAX_LENGTH) : '',
			text: typeof row.text === 'string' ? clampText(cleanText(row.text), SENTENCE_MAX_LENGTH) : '',
		}))
		.filter((row) => row.who !== '' && row.text !== '')
		.slice(0, MAX_PAYERS);
}

/** Only evidence the model marked certain is kept; a source it is unsure of is never shown. */
function readCertainEvidence(value: unknown): string[] {
	if (!Array.isArray(value)) return [];

	return value
		.filter(
			(item): item is { text: string; certain: true } =>
				typeof item === 'object' &&
				item !== null &&
				(item as { certain?: unknown }).certain === true &&
				typeof (item as { text?: unknown }).text === 'string',
		)
		.map((item) => clampText(cleanText(item.text), SENTENCE_MAX_LENGTH))
		.filter((text) => text !== '')
		.slice(0, MAX_EVIDENCE);
}

function nonEmpty(list: string[], name: string): string[] {
	if (list.length === 0) throw new ModelAnswerError(`"${name}" is empty`);

	return list;
}

/** Exported for tests: the raw answer checked, cleaned and clamped. Throws on a broken one. */
export function readHypothesis(raw: string): HypothesisDraft {
	const answer = parseJsonObject(raw);
	const reasoning = requiredText(answer.reasoning, 'reasoning', REASONING_MAX_LENGTH);
	const evidence = readCertainEvidence(answer.evidence);

	return {
		linePersonal: requiredText(answer.linePersonal, 'linePersonal', IMPACT_LINE_SENTENCE_MAX),
		lineCollective: requiredText(answer.lineCollective, 'lineCollective', IMPACT_LINE_SENTENCE_MAX),
		stateOnly: answer.stateOnly === true,
		personal: nonEmpty(
			textList(answer.personal, 'personal', MAX_SENTENCES, SENTENCE_MAX_LENGTH),
			'personal',
		),
		collective: nonEmpty(
			textList(answer.collective, 'collective', MAX_SENTENCES, SENTENCE_MAX_LENGTH),
			'collective',
		),
		whoPays: readPayers(answer.whoPays),
		// The contract has no field for evidence: what the model is certain of closes the reasoning.
		reasoning: [reasoning, ...evidence].join(' '),
		mainAssumption: withoutAssumptionLabel(
			requiredText(answer.mainAssumption, 'mainAssumption', SENTENCE_MAX_LENGTH),
		),
		gaps: textList(answer.gaps ?? [], 'gaps', MAX_GAPS, SENTENCE_MAX_LENGTH),
		disputed: answer.disputed === true,
	};
}

/** Every sentence of a draft, for the language check. */
export function draftTexts(draft: HypothesisDraft): string[] {
	return [
		draft.linePersonal,
		draft.lineCollective,
		...draft.personal,
		...draft.collective,
		...draft.whoPays.flatMap((row) => [row.who, row.text]),
		draft.reasoning,
		draft.mainAssumption,
		...draft.gaps,
	];
}

export interface HypothesisInput {
	question: string;
	text: string;
	/** A matched card without formulas: its claim and gaps are context. */
	card: MechanismCard | undefined;
	timeoutMs: number;
}

export function hypothesizeProposal(
	ask: AskModel,
	input: HypothesisInput,
): Promise<HypothesisDraft> {
	return runModelStep(ask, {
		name: 'hypothesize',
		prompt: {
			tier: 'heavy',
			system: HYPOTHESIS_SYSTEM,
			user: buildHypothesisInput(input.question, input.text, input.card),
			maxTokens: HYPOTHESIS_MAX_TOKENS,
		},
		timeoutMs: input.timeoutMs,
		read: readHypothesis,
	});
}

export interface HypothesisContext {
	/** The lesson's pack, when it has one: its titles and version are recorded. */
	pack: ModelPack | undefined;
	card: MechanismCard | undefined;
	restatement: string;
}

/** The stored fields of a hypothesis. Block titles are the pack's; without a pack they are empty. */
export function buildHypothesisEstimate(
	draft: HypothesisDraft,
	context: HypothesisContext,
): ReadyEstimateFields {
	const titles = context.pack?.blockTitles;
	const byState = context.card ? context.card.flags.law : draft.stateOnly;

	return {
		kind: 'hypothesis',
		packId: context.pack?.id ?? null,
		modelVersion: context.pack?.version ?? null,
		cardId: context.card?.id ?? null,
		restatement: context.restatement,
		linePersonal: draft.linePersonal,
		lineCollective: draft.lineCollective,
		personal: { title: titles?.personal ?? '', sentences: draft.personal },
		collective: {
			title: (byState ? titles?.collectiveLaw : titles?.collective) ?? '',
			sentences: draft.collective,
		},
		whoPays: { title: titles?.whoPays ?? '', rows: draft.whoPays },
		reasoning: draft.reasoning,
		mainAssumption: draft.mainAssumption,
		gaps: draft.gaps,
		disputed: draft.disputed,
	};
}
