import { NEEDS_RAW_NEED_MAX_CHARS } from '@freedi/shared-types';
import { callLLM, type ReasoningEffort } from '../../../config/openai-chat';
import { LLM_MODEL_HEAVY } from '../../../config/gemini';
import { checkLanguage, type LanguageVerdict } from '../../../fn_profanityChecker';
import { logError } from '../../../utils/errorHandling';
import { DeadlineError, withDeadline } from './deadline';
import { buildMixSystemPrompt, buildMixUserPrompt, MIX_PROMPT_VERSION } from './mixPrompt';
import {
	validateMix,
	type MixedNeed,
	type MixItem,
	type MixMetrics,
	type MixRepairs,
	type MixValidation,
} from './mixValidate';
import { cleanStudentText, comparableText } from './studentText';

/** Merges what a class wrote into its needs. Reads and writes no database. */

/** One deadline per attempt: the first try, then one retry. */
export const MIX_ATTEMPT_DEADLINES_MS: readonly number[] = [20_000, 15_000];
/** The teacher is offered the manual pick no later than this. */
export const MIX_TOTAL_BUDGET_MS = 40_000;
export const MIX_LANGUAGE_DEADLINE_MS = 4_000;
const MIX_MAX_OUTPUT_TOKENS = 1_200;
const OPERATION = 'classroom.needs.mixNeeds';

export interface RawNeed {
	/** The caller's id. It may contain a uid, so it reaches neither the model nor the log. */
	rawId: string;
	text: string;
}

export interface MixNeedsInput {
	question: string;
	needsCount: number;
	rawNeeds: readonly RawNeed[];
}

export interface MixSettings {
	model: string;
	effort: ReasoningEffort;
	/** Defaults to `MIX_ATTEMPT_DEADLINES_MS`. */
	deadlinesMs?: readonly number[];
}

/**
 * Measured, not guessed (docs/design/class-needs-game/ai-eval-2026-12-21.md): with any
 * hidden reasoning this model misses the deadline; the prompt makes it plan on paper.
 */
export const DEFAULT_MIX_SETTINGS: MixSettings = { model: LLM_MODEL_HEAVY, effort: 'none' };

export interface MixDeps {
	callModel: typeof callLLM;
	checkLanguage: (text: string) => Promise<LanguageVerdict>;
	now: () => number;
}

const DEFAULT_DEPS: MixDeps = { callModel: callLLM, checkLanguage, now: Date.now };

export type MixAttemptOutcome = 'valid' | 'invalid' | 'offensive' | 'late' | 'error';

export interface MixAttempt {
	outcome: MixAttemptOutcome;
	/** The model call alone, without the language check. */
	ms: number;
	errors: string[];
}

/**
 * Enough to judge the quality after a real game. No uid, no name, no table; the
 * sentences themselves are children's text, so the caller stores it, never prints it.
 */
export interface MixLogRecord {
	call: 'mixNeeds';
	promptVersion: string;
	model: string;
	effort: ReasoningEffort;
	question: string;
	targetCount: number;
	rawNeeds: MixItem[];
	needs: MixedNeed[];
	unassigned: string[];
	attempts: MixAttempt[];
	totalMs: number;
	repairs?: MixRepairs;
	metrics?: MixMetrics;
}

export interface MixResultNeed {
	text: string;
	rawIds: string[];
	/** The language check could not answer; nobody was accused. */
	languageUnchecked: boolean;
}

export type MixFailure = 'no-raw-needs' | 'timeout' | 'invalid' | 'unavailable';

export type MixNeedsResult =
	| { ok: true; needs: MixResultNeed[]; unassignedRawIds: string[]; log: MixLogRecord }
	| { ok: false; reason: MixFailure; log: MixLogRecord };

export interface PreparedNeeds {
	items: MixItem[];
	/** itemId → every raw id that wrote exactly this sentence. */
	rawIdsOf: Map<string, string[]>;
	emptyRawIds: string[];
}

export function prepareRawNeeds(rawNeeds: readonly RawNeed[]): PreparedNeeds {
	const bySentence = new Map<string, { text: string; rawIds: string[] }>();
	const emptyRawIds: string[] = [];

	for (const { rawId, text } of rawNeeds) {
		const cleaned = [...cleanStudentText(text)].slice(0, NEEDS_RAW_NEED_MAX_CHARS).join('').trim();
		const key = comparableText(cleaned);
		const existing = bySentence.get(key);
		if (key === '') emptyRawIds.push(rawId);
		else if (existing) existing.rawIds.push(rawId);
		else bySentence.set(key, { text: cleaned, rawIds: [rawId] });
	}

	const items: MixItem[] = [];
	const rawIdsOf = new Map<string, string[]>();
	[...bySentence.values()].forEach(({ text, rawIds }, index) => {
		const itemId = `r${index + 1}`;
		items.push({ itemId, text, count: rawIds.length });
		rawIdsOf.set(itemId, rawIds);
	});

	return { items, rawIdsOf, emptyRawIds };
}

export async function mixNeeds(
	input: MixNeedsInput,
	settings: MixSettings = DEFAULT_MIX_SETTINGS,
	deps: MixDeps = DEFAULT_DEPS,
): Promise<MixNeedsResult> {
	const startedAt = deps.now();
	const prepared = prepareRawNeeds(input.rawNeeds);
	const targetCount = Math.min(input.needsCount, prepared.items.length);
	const attempts: MixAttempt[] = [];
	const log = (mix?: ValidMix): MixLogRecord => ({
		call: 'mixNeeds',
		promptVersion: MIX_PROMPT_VERSION,
		model: settings.model,
		effort: settings.effort,
		question: input.question,
		targetCount,
		rawNeeds: prepared.items,
		needs: mix?.needs ?? [],
		unassigned: mix?.unassigned ?? [],
		attempts,
		totalMs: deps.now() - startedAt,
		...(mix ? { repairs: mix.repairs, metrics: mix.metrics } : {}),
	});
	if (targetCount < 1) return { ok: false, reason: 'no-raw-needs', log: log() };

	for (const deadlineMs of settings.deadlinesMs ?? MIX_ATTEMPT_DEADLINES_MS) {
		const previousErrors = attempts[attempts.length - 1]?.errors ?? [];
		const { attempt, mix } = await runAttempt({
			user: buildMixUserPrompt(cleanStudentText(input.question), prepared.items, previousErrors),
			items: prepared.items,
			targetCount,
			deadlineMs,
			settings,
			deps,
		});
		attempts.push(attempt);
		if (!mix) continue;

		const languageBudgetMs = MIX_TOTAL_BUDGET_MS - (deps.now() - startedAt);
		const verdicts = await checkNeedsLanguage(mix.needs, languageBudgetMs, deps);
		const offensive = verdicts.flatMap((verdict, i) => (verdict === 'offensive' ? [i + 1] : []));
		if (offensive.length === 0) return toResult(mix, verdicts, prepared, log(mix));

		attempt.outcome = 'offensive';
		attempt.errors = offensive.map((position) => `Need ${position} contains offensive language.`);
	}

	return { ok: false, reason: failureOf(attempts), log: log() };
}

type ValidMix = Extract<MixValidation, { ok: true }>;

interface AttemptInput {
	user: string;
	items: readonly MixItem[];
	targetCount: number;
	deadlineMs: number;
	settings: MixSettings;
	deps: MixDeps;
}

async function runAttempt(
	input: AttemptInput,
): Promise<{ attempt: MixAttempt; mix: ValidMix | null }> {
	const { deps, settings, targetCount, deadlineMs } = input;
	const startedAt = deps.now();
	const attemptOf = (outcome: MixAttemptOutcome, errors: string[] = []): MixAttempt => ({
		outcome,
		ms: deps.now() - startedAt,
		errors,
	});

	try {
		const answer = await withDeadline(
			deps.callModel({
				model: settings.model,
				reasoningEffort: settings.effort,
				system: buildMixSystemPrompt(targetCount),
				user: input.user,
				maxTokens: MIX_MAX_OUTPUT_TOKENS,
				jsonMode: true,
			}),
			deadlineMs,
		);
		const validation = validateMix(answer, input.items, targetCount);

		return validation.ok
			? { attempt: attemptOf('valid'), mix: validation }
			: { attempt: attemptOf('invalid', validation.errors), mix: null };
	} catch (error) {
		logError(error, {
			operation: OPERATION,
			metadata: { model: settings.model, effort: settings.effort, deadlineMs },
		});

		return { attempt: attemptOf(error instanceof DeadlineError ? 'late' : 'error'), mix: null };
	}
}

/** A check that is late or down answers `unchecked`; it never stops a class. */
async function checkNeedsLanguage(
	needs: readonly MixedNeed[],
	budgetMs: number,
	deps: MixDeps,
): Promise<LanguageVerdict[]> {
	const deadlineMs = Math.max(0, Math.min(MIX_LANGUAGE_DEADLINE_MS, budgetMs));

	return Promise.all(
		needs.map(async (need): Promise<LanguageVerdict> => {
			try {
				return await withDeadline(deps.checkLanguage(need.text), deadlineMs);
			} catch (error) {
				logError(error, { operation: `${OPERATION}.language` });

				return 'unchecked';
			}
		}),
	);
}

function toResult(
	mix: ValidMix,
	verdicts: readonly LanguageVerdict[],
	prepared: PreparedNeeds,
	log: MixLogRecord,
): MixNeedsResult {
	const rawIdsFor = (itemIds: readonly string[]): string[] =>
		itemIds.flatMap((itemId) => prepared.rawIdsOf.get(itemId) ?? []);

	return {
		ok: true,
		needs: mix.needs.map((need, index) => ({
			text: need.text,
			rawIds: rawIdsFor(need.sources),
			languageUnchecked: verdicts[index] === 'unchecked',
		})),
		unassignedRawIds: [...rawIdsFor(mix.unassigned), ...prepared.emptyRawIds],
		log,
	};
}

function failureOf(attempts: readonly MixAttempt[]): MixFailure {
	const last = attempts[attempts.length - 1]?.outcome;
	if (last === 'late') return 'timeout';
	if (last === 'error') return 'unavailable';

	return 'invalid';
}
