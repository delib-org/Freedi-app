/**
 * Offline test of "check a proposal" on gold labels (architecture 4.4), cache off.
 * Calls the real module and the real model; touches no database.
 *
 * USAGE (from functions/):
 *   npx tsx scripts/needsGame/evalCheck.ts --gold check-gold --settings luna/none,luna/none/3 --runs 5 --out check.json
 *   npx tsx scripts/needsGame/evalCheck.ts --read check.json      only prints the table again
 */
import { mkdirSync, writeFileSync } from 'fs';
import { resolve } from 'path';
import { checkProposal, type CheckLogRecord } from '../../src/classroom/needs/ai/checkProposal';
import { CHECK_PROMPT_VERSION } from '../../src/classroom/needs/ai/checkPrompt';
import { printCheckTable } from './checkTable';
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

export interface GoldProposal {
	id: string;
	kind: string;
	text: string;
	/** 1-based positions of the needs it answers. */
	answered: number[];
}

export interface GoldList {
	id: string;
	question: string;
	needs: string[];
	proposals: GoldProposal[];
}

interface RobustnessCase {
	list: string;
	base?: string;
	text: string;
}

export type CheckGroup = 'gold' | 'steering' | 'everything' | 'oneWord';

interface CheckCase {
	group: CheckGroup;
	/** Unique inside its group. */
	id: string;
	/** The gold proposal this text was made from. */
	base: string;
	list: GoldList;
	text: string;
}

export interface CheckRun {
	group: CheckGroup;
	id: string;
	base: string;
	setting: string;
	run: number;
	/** One character per need, "1" answered; null when the check failed. */
	bits: string | null;
	ms: number;
	attempts: CheckLogRecord['attempts'];
}

export interface CheckResults {
	promptVersion: string;
	gold: string;
	usd: number;
	tokens: Record<string, TokenUse>;
	runs: CheckRun[];
}

export function readGold(name: string): GoldList[] {
	return readJson<{ lists: GoldList[] }>(resolve(FIXTURES_DIR, `${name}.json`)).lists;
}

function goldCases(lists: readonly GoldList[]): CheckCase[] {
	return lists.flatMap((list) =>
		list.proposals.map(({ id, text }) => ({ group: 'gold' as const, id, base: id, list, text })),
	);
}

function robustnessCases(lists: readonly GoldList[]): CheckCase[] {
	const cases = readJson<Record<Exclude<CheckGroup, 'gold'>, RobustnessCase[]>>(
		resolve(FIXTURES_DIR, 'check-robustness.json'),
	);

	return (['steering', 'everything', 'oneWord'] as const).flatMap((group) =>
		cases[group].flatMap(({ list: listId, base = '', text }, index) => {
			const list = lists.find(({ id }) => id === listId);

			return list ? [{ group, id: `${group}-${index + 1}`, base, list, text }] : [];
		}),
	);
}

async function runOnce(job: CheckCase & { setting: string; run: number }): Promise<CheckRun> {
	const { group, id, base, list, text, setting, run } = job;
	const result = await checkProposal(
		{
			question: list.question,
			proposalText: text,
			needs: list.needs.map((need, index) => ({ needId: `${list.id}-${index + 1}`, text: need })),
			needsVersion: 1,
		},
		parseSetting(setting),
	);

	return {
		group,
		id,
		base,
		setting,
		run,
		bits: result.ok ? Object.values(result.coverage).join('') : null,
		ms: result.log.totalMs,
		attempts: result.log.attempts,
	};
}

async function evaluate(outFile: string): Promise<CheckResults> {
	startMeteredClient();
	const gold = argument('gold', 'check-gold-dev');
	const lists = readGold(gold);
	const cases = [...goldCases(lists), ...robustnessCases(lists)];
	const settings = argument('settings', 'luna/none').split(',');
	const runNumbers = Array.from({ length: Number(argument('runs', '5')) }, (_, i) => i + 1);
	const jobs = runNumbers.flatMap((run) =>
		settings.flatMap((setting) => cases.map((oneCase) => ({ ...oneCase, setting, run }))),
	);
	const runs = await runPool(
		jobs,
		{
			concurrency: Number(argument('concurrency', '6')),
			maxUsd: Number(argument('max-usd', '1')),
		},
		runOnce,
	);
	await settleCalls();
	const results: CheckResults = {
		promptVersion: CHECK_PROMPT_VERSION,
		gold,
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
		? readJson<CheckResults>(resolve(RESULTS_DIR, readName))
		: await evaluate(resolve(RESULTS_DIR, argument('out', 'check-dev.json')));
	print(`prompt ${results.promptVersion}, spent $${results.usd.toFixed(4)}`);
	print(JSON.stringify(results.tokens));
	printCheckTable(results.runs, readGold(results.gold));
}

if (require.main === module) {
	main().catch((error: unknown) => {
		console.error('evalCheck failed:', error);
		process.exit(1);
	});
}
