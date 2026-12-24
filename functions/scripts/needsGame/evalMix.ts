/**
 * Offline test of "mix the needs" on synthetic sentences (architecture 4.4).
 * Calls the real module and the real model; touches no database.
 *
 * USAGE (from functions/):
 *   npx tsx scripts/needsGame/evalMix.ts --sets phones,lot --settings terra/low --runs 20 --out mix.json
 *   npx tsx scripts/needsGame/evalMix.ts --read mix.json        only prints the table again
 */
import { mkdirSync, writeFileSync } from 'fs';
import { resolve } from 'path';
import { mixNeeds, type MixAttempt } from '../../src/classroom/needs/ai/mixNeeds';
import { MIX_PROMPT_VERSION } from '../../src/classroom/needs/ai/mixPrompt';
import type { MixMetrics, MixRepairs } from '../../src/classroom/needs/ai/mixValidate';
import {
	argument,
	FIXTURES_DIR,
	parseSetting,
	print,
	readJson,
	RESULTS_DIR,
	runPool,
	settleCalls,
	spentUsd,
	startMeteredClient,
	tokenUse,
	type TokenUse,
} from './evalLib';
import { printMixTable } from './mixTable';

export interface MixFixture {
	id: string;
	question: string;
	needsCount: number;
	minorityThemes: string[];
	sentences: { id: string; theme: string; text: string }[];
}

export interface MixRun {
	set: string;
	setting: string;
	run: number;
	ok: boolean;
	needs: { text: string; from: string[] }[];
	unassigned: string[];
	attempts: MixAttempt[];
	totalMs: number;
	uncheckedCount: number;
	metrics?: MixMetrics;
	repairs?: MixRepairs;
}

export interface MixResults {
	promptVersion: string;
	usd: number;
	tokens: Record<string, TokenUse>;
	runs: MixRun[];
}

const CONCURRENCY = Number(argument('concurrency', '4'));
/** Only to see the quality of a setting that is too slow for the class. */
const DEADLINES_MS = argument('deadlines-ms', '').split(',').filter(Boolean).map(Number);
const MAX_USD = argument('max-usd', '3');

interface MixJob {
	fixture: MixFixture;
	setting: string;
	run: number;
}

export function readMixFixture(set: string): MixFixture {
	return readJson<MixFixture>(resolve(FIXTURES_DIR, `mix-${set}.json`));
}

async function runOnce({ fixture, setting, run }: MixJob): Promise<MixRun> {
	const { model, effort } = parseSetting(setting);
	const result = await mixNeeds(
		{
			question: fixture.question,
			needsCount: fixture.needsCount,
			rawNeeds: fixture.sentences.map(({ id, text }) => ({ rawId: id, text })),
		},
		{ model, effort, ...(DEADLINES_MS.length > 0 ? { deadlinesMs: DEADLINES_MS } : {}) },
	);
	const { attempts, totalMs, metrics, repairs } = result.log;

	return {
		set: fixture.id,
		setting,
		run,
		ok: result.ok,
		needs: result.ok ? result.needs.map(({ text, rawIds }) => ({ text, from: rawIds })) : [],
		unassigned: result.ok ? result.unassignedRawIds : [],
		attempts,
		totalMs,
		uncheckedCount: result.ok ? result.needs.filter((need) => need.languageUnchecked).length : 0,
		metrics,
		repairs,
	};
}

async function evaluate(outFile: string): Promise<MixResults> {
	startMeteredClient();
	const fixtures = argument('sets', 'party').split(',').map(readMixFixture);
	const settings = argument('settings', 'terra/low').split(',');
	const runNumbers = Array.from({ length: Number(argument('runs', '5')) }, (_, i) => i + 1);
	const jobs = runNumbers.flatMap((run) =>
		settings.flatMap((setting) => fixtures.map((fixture) => ({ fixture, setting, run }))),
	);
	const runs = await runPool(jobs, { concurrency: CONCURRENCY, maxUsd: Number(MAX_USD) }, runOnce);
	await settleCalls();
	const results: MixResults = {
		promptVersion: MIX_PROMPT_VERSION,
		usd: spentUsd(),
		tokens: Object.fromEntries(tokenUse),
		runs,
	};
	mkdirSync(RESULTS_DIR, { recursive: true });
	writeFileSync(outFile, `${JSON.stringify(results)}\n`);

	return results;
}

async function main(): Promise<void> {
	const readName = argument('read', '');
	const results = readName
		? readJson<MixResults>(resolve(RESULTS_DIR, readName))
		: await evaluate(resolve(RESULTS_DIR, argument('out', 'mix-dev.json')));
	print(`prompt ${results.promptVersion}, spent $${results.usd.toFixed(3)}`);
	print(JSON.stringify(results.tokens));
	printMixTable(results.runs);
}

if (require.main === module) {
	main().catch((error: unknown) => {
		console.error('evalMix failed:', error);
		process.exit(1);
	});
}
