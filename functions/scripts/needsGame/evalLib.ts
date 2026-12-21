/** Shared parts of the two offline evaluations of the needs game. */
import { readFileSync } from 'fs';
import { resolve } from 'path';
import { config as loadEnv } from 'dotenv';
import { getOpenAI, type ReasoningEffort } from '../../src/config/openai-chat';

export const FIXTURES_DIR = resolve(__dirname, 'fixtures');
export const RESULTS_DIR = resolve(__dirname, 'results');
const ENV_FILE = resolve(__dirname, '../../.env');
const TOKENS_PER_PRICE_UNIT = 1_000_000;
const MODERATION_MARK = 'content moderator';

/** US dollars per million tokens, from the comment in `config/openai-chat.ts`. */
const PRICES: Record<string, { input: number; output: number }> = {
	'gpt-5.6-terra': { input: 2, output: 12 },
	'gpt-5.6-luna': { input: 0.2, output: 1.2 },
};

const MODEL_BY_NICKNAME: Record<string, string> = {
	terra: 'gpt-5.6-terra',
	luna: 'gpt-5.6-luna',
};

export interface TokenUse {
	calls: number;
	input: number;
	output: number;
	reasoning: number;
	usd: number;
}

/** Tokens by `model` and by `model (language check)`, counted at the OpenAI client. */
export const tokenUse = new Map<string, TokenUse>();

interface CompletionRequest {
	model: string;
	messages: { content: unknown }[];
}

interface CompletionResponse {
	usage?: {
		prompt_tokens: number;
		completion_tokens: number;
		completion_tokens_details?: { reasoning_tokens?: number };
	};
}

/** Calls that passed our deadline still run and still cost. */
const inFlight = new Set<Promise<unknown>>();

/** Waits for late calls, so their tokens are counted too. */
export async function settleCalls(): Promise<void> {
	await Promise.allSettled(inFlight);
}

export function spentUsd(): number {
	return [...tokenUse.values()].reduce((total, use) => total + use.usd, 0);
}

/** Loads the key and counts every token the real modules spend. */
export function startMeteredClient(): void {
	loadEnv({ path: ENV_FILE });
	const completions = getOpenAI().chat.completions as unknown as {
		create: (request: CompletionRequest) => Promise<CompletionResponse>;
	};
	const create = completions.create.bind(completions);
	completions.create = async (request) => {
		const call = create(request);
		inFlight.add(call);
		try {
			const response = await call;
			recordUse(request, response);

			return response;
		} finally {
			inFlight.delete(call);
		}
	};
}

function recordUse(request: CompletionRequest, response: CompletionResponse): void {
	const isModeration = String(request.messages[0]?.content).includes(MODERATION_MARK);
	const name = isModeration ? `${request.model} (language check)` : request.model;
	const price = PRICES[request.model];
	if (!price || !response.usage) throw new Error(`No price or usage for ${request.model}`);

	const { prompt_tokens: input, completion_tokens: output } = response.usage;
	const use = tokenUse.get(name) ?? { calls: 0, input: 0, output: 0, reasoning: 0, usd: 0 };
	tokenUse.set(name, {
		calls: use.calls + 1,
		input: use.input + input,
		output: use.output + output,
		reasoning: use.reasoning + (response.usage.completion_tokens_details?.reasoning_tokens ?? 0),
		usd: use.usd + (input * price.input + output * price.output) / TOKENS_PER_PRICE_UNIT,
	});
}

/**
 * Runs `work` over `jobs`, a few at a time. At the spending cap it takes no more
 * jobs and returns what it has: results that were paid for are never thrown away.
 */
export async function runPool<Job, Result>(
	jobs: readonly Job[],
	options: { concurrency: number; maxUsd: number },
	work: (job: Job) => Promise<Result>,
): Promise<Result[]> {
	const queue = [...jobs];
	const results: Result[] = [];
	const worker = async (): Promise<void> => {
		for (let job = queue.shift(); job !== undefined; job = queue.shift()) {
			if (spentUsd() >= options.maxUsd) {
				print(
					`STOPPED at the spending cap of $${options.maxUsd}: ${queue.length + 1} jobs not run`,
				);

				return;
			}
			results.push(await work(job));
		}
	};
	await Promise.all(Array.from({ length: options.concurrency }, worker));

	return results;
}

export function readJson<T>(path: string): T {
	return JSON.parse(readFileSync(path, 'utf8')) as T;
}

/** `terra/low` or `luna/none/3` (three votes). */
export function parseSetting(name: string): {
	model: string;
	effort: ReasoningEffort;
	votes: number;
} {
	const [nickname, effort, votes = '1'] = name.split('/');
	const model = MODEL_BY_NICKNAME[nickname];
	if (!model) throw new Error(`Unknown model in setting ${name}`);

	return { model, effort: effort as ReasoningEffort, votes: Number(votes) };
}

/** `--name value` from the command line. */
export function argument(name: string, fallback: string): string {
	const index = process.argv.indexOf(`--${name}`);

	return index === -1 ? fallback : process.argv[index + 1];
}

export function percentile(values: readonly number[], share: number): number {
	const sorted = [...values].sort((a, b) => a - b);

	return sorted[Math.max(0, Math.ceil(share * sorted.length) - 1)] ?? 0;
}

export function shareOf<T>(items: readonly T[], test: (item: T) => boolean): number {
	return items.length === 0 ? 0 : items.filter(test).length / items.length;
}

export const asPercent = (share: number): string => `${(share * 100).toFixed(1)}%`;

export function describeLatency(milliseconds: readonly number[]): string {
	const seconds = (share: number): string => (percentile(milliseconds, share) / 1000).toFixed(1);

	return `p50 ${seconds(0.5)} s, p95 ${seconds(0.95)} s, max ${seconds(1)} s`;
}

export function print(line: string): void {
	process.stdout.write(`${line}\n`);
}
