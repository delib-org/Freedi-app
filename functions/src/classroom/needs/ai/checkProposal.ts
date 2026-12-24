import { checkProposalText, countWords } from '@freedi/shared-types';
import { callLLM, type ReasoningEffort } from '../../../config/openai-chat';
import { LLM_MODEL_FAST } from '../../../config/gemini';
import { logError } from '../../../utils/errorHandling';
import { buildCheckCacheKey, type Coverage, type ProposalCheckCache } from './checkCache';
import {
	buildCheckUserPrompt,
	CHECK_PROMPT_VERSION,
	CHECK_SYSTEM_PROMPT,
	type CheckPromptNeed,
} from './checkPrompt';
import { DeadlineError, withDeadline } from './deadline';
import { cleanStudentText } from './studentText';

/** Says which needs of the class one proposal answers. Reads and writes no database. */

/** One deadline per attempt: the first try, then one retry. */
export const CHECK_ATTEMPT_DEADLINES_MS: readonly number[] = [6_000, 4_000];
const CHECK_MAX_OUTPUT_TOKENS = 300;
const OPERATION = 'classroom.needs.checkProposal';

export interface CheckProposalInput {
	question: string;
	proposalText: string;
	needs: readonly { needId: string; text: string }[];
	needsVersion: number;
	/** The plan's word limit; absent: the game's default. */
	maxWords?: number;
}

export interface CheckSettings {
	model: string;
	effort: ReasoningEffort;
	/** 1, or an odd number of parallel calls with a majority per need. */
	votes: number;
}

export const DEFAULT_CHECK_SETTINGS: CheckSettings = {
	model: LLM_MODEL_FAST,
	effort: 'none',
	votes: 1,
};

export interface CheckDeps {
	callModel: typeof callLLM;
	now: () => number;
	/** Absent: every check asks the model. */
	cache?: ProposalCheckCache;
}

const DEFAULT_DEPS: CheckDeps = { callModel: callLLM, now: Date.now };

export type CheckAttemptOutcome = 'valid' | 'invalid' | 'late' | 'error';

/** Enough to judge the quality after a real game. No uid, no name, no table. */
export interface CheckLogRecord {
	call: 'checkProposal';
	promptVersion: string;
	model: string;
	effort: ReasoningEffort;
	votes: number;
	question: string;
	proposal: string;
	needs: { needId: string; text: string }[];
	coverage: Coverage | null;
	/** One entry per model call, in the order they ended. */
	attempts: { outcome: CheckAttemptOutcome; ms: number }[];
	totalMs: number;
	fromCache: boolean;
	metrics: {
		words: number;
		answeredCount: number;
		/** Needs on which the parallel votes disagreed. */
		splitVoteCount: number;
	};
}

export type CheckFailure = 'empty' | 'too-long' | 'timeout' | 'invalid' | 'unavailable';

export type CheckProposalResult =
	| { ok: true; coverage: Coverage; log: CheckLogRecord }
	| { ok: false; reason: CheckFailure; log: CheckLogRecord };

export async function checkProposal(
	input: CheckProposalInput,
	settings: CheckSettings = DEFAULT_CHECK_SETTINGS,
	deps: CheckDeps = DEFAULT_DEPS,
): Promise<CheckProposalResult> {
	const startedAt = deps.now();
	const proposal = cleanStudentText(input.proposalText);
	const attempts: CheckLogRecord['attempts'] = [];
	const log = (
		coverage: Coverage | null,
		fromCache = false,
		splitVoteCount = 0,
	): CheckLogRecord => ({
		call: 'checkProposal',
		promptVersion: CHECK_PROMPT_VERSION,
		...settings,
		question: input.question,
		proposal,
		needs: input.needs.map(({ needId, text }) => ({ needId, text })),
		coverage,
		attempts,
		totalMs: deps.now() - startedAt,
		fromCache,
		metrics: {
			words: countWords(proposal),
			answeredCount: Object.values(coverage ?? {}).filter((degree) => degree > 0).length,
			splitVoteCount,
		},
	});

	const refusal = refusalOf(proposal, input.maxWords);
	if (refusal) return { ok: false, reason: refusal, log: log(null) };

	const cacheKey = buildCheckCacheKey({
		...settings,
		proposalText: proposal,
		needsVersion: input.needsVersion,
		promptVersion: CHECK_PROMPT_VERSION,
	});
	const cached = await readCache(deps.cache, cacheKey);
	if (cached) return { ok: true, coverage: cached, log: log(cached, true) };

	const promptNeeds = input.needs.map(({ text }, index) => ({ key: `n${index + 1}`, text }));
	const user = buildCheckUserPrompt(cleanStudentText(input.question), promptNeeds, proposal);
	const votes = await Promise.all(
		Array.from({ length: settings.votes }, () =>
			castVote({ user, promptNeeds, settings, deps, attempts }),
		),
	);
	const valid = votes.filter((vote): vote is boolean[] => vote !== null);
	if (valid.length === 0) return { ok: false, reason: failureOf(attempts), log: log(null) };

	const { coverage, splitVoteCount } = countVotes(input.needs, valid);
	await writeCache(deps.cache, cacheKey, coverage);

	return { ok: true, coverage, log: log(coverage, false, splitVoteCount) };
}

/** The same rule the phone applies, so a text it accepted is never refused here. */
function refusalOf(proposal: string, maxWords?: number): 'empty' | 'too-long' | null {
	const check = checkProposalText(proposal, maxWords);
	if (check.ok) return null;

	return check.problem === 'empty' ? 'empty' : 'too-long';
}

interface VoteInput {
	user: string;
	promptNeeds: readonly CheckPromptNeed[];
	settings: CheckSettings;
	deps: CheckDeps;
	attempts: CheckLogRecord['attempts'];
}

/** One model opinion, with one retry; null when neither try gave a usable answer. */
async function castVote(input: VoteInput): Promise<boolean[] | null> {
	const { deps, settings, attempts } = input;

	for (const deadlineMs of CHECK_ATTEMPT_DEADLINES_MS) {
		const startedAt = deps.now();
		const record = (outcome: CheckAttemptOutcome): void => {
			attempts.push({ outcome, ms: deps.now() - startedAt });
		};
		try {
			const answer = await withDeadline(
				deps.callModel({
					model: settings.model,
					reasoningEffort: settings.effort,
					system: CHECK_SYSTEM_PROMPT,
					user: input.user,
					maxTokens: CHECK_MAX_OUTPUT_TOKENS,
					jsonMode: true,
				}),
				deadlineMs,
			);
			const verdicts = parseVerdicts(
				answer,
				input.promptNeeds.map((need) => need.key),
			);
			record(verdicts ? 'valid' : 'invalid');
			if (verdicts) return verdicts;
		} catch (error) {
			record(error instanceof DeadlineError ? 'late' : 'error');
			logError(error, { operation: OPERATION, metadata: { ...settings, deadlineMs } });
		}
	}

	return null;
}

/** Exactly one boolean per key and no other key; anything else is no answer. */
export function parseVerdicts(answer: string, keys: readonly string[]): boolean[] | null {
	let json: unknown;
	try {
		json = JSON.parse(answer);
	} catch {
		return null;
	}
	if (typeof json !== 'object' || json === null || Array.isArray(json)) return null;

	const byKey = new Map<string, unknown>(Object.entries(json));
	if (byKey.size !== keys.length) return null;
	const verdicts = keys.map((key) => byKey.get(key));

	return verdicts.every((verdict): verdict is boolean => typeof verdict === 'boolean')
		? verdicts
		: null;
}

/** A tie (one vote was lost) counts as not answered. */
function countVotes(
	needs: CheckProposalInput['needs'],
	votes: readonly boolean[][],
): { coverage: Coverage; splitVoteCount: number } {
	const coverage: Coverage = {};
	let splitVoteCount = 0;
	needs.forEach(({ needId }, index) => {
		const yes = votes.filter((vote) => vote[index]).length;
		coverage[needId] = yes * 2 > votes.length ? 1 : 0;
		if (yes > 0 && yes < votes.length) splitVoteCount += 1;
	});

	return { coverage, splitVoteCount };
}

function failureOf(attempts: CheckLogRecord['attempts']): CheckFailure {
	const last = attempts[attempts.length - 1]?.outcome;
	if (last === 'late') return 'timeout';
	if (last === 'error') return 'unavailable';

	return 'invalid';
}

/** A cache that is down costs one more model call, never the check itself. */
async function readCache(
	cache: ProposalCheckCache | undefined,
	key: string,
): Promise<Coverage | null> {
	try {
		return (await cache?.get(key)) ?? null;
	} catch (error) {
		logError(error, { operation: `${OPERATION}.readCache` });

		return null;
	}
}

async function writeCache(
	cache: ProposalCheckCache | undefined,
	key: string,
	coverage: Coverage,
): Promise<void> {
	try {
		await cache?.set(key, coverage);
	} catch (error) {
		logError(error, { operation: `${OPERATION}.writeCache` });
	}
}
