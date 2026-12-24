/** Scores check runs against the gold labels and against each other. */
import type { CheckGroup, CheckRun, GoldList } from './evalCheck';
import { asPercent, describeLatency, print, shareOf } from './evalLib';

const ANSWERED = '1';
const MAX_ONE_WORD_FLIPS = 1;
const MAX_ANSWERED_BY_EVERYTHING = 1;

type AnsweredRun = CheckRun & { bits: string };

interface Judgment {
	proposal: string;
	need: string;
	gold: boolean;
	said: boolean;
}

const hasBits = (run: CheckRun): run is AnsweredRun => run.bits !== null;
const flips = (a: string, b: string): number =>
	[...a].filter((bit, index) => bit !== b[index]).length;
const countAnswered = (bits: string): number => [...bits].filter((bit) => bit === ANSWERED).length;

function goldJudgments(runs: readonly AnsweredRun[], lists: readonly GoldList[]): Judgment[] {
	return runs.flatMap((run) => {
		const list = lists.find(({ proposals }) => proposals.some(({ id }) => id === run.id));
		const proposal = list?.proposals.find(({ id }) => id === run.id);
		if (!list || !proposal) return [];

		return list.needs.map((need, index) => ({
			proposal: run.id,
			need: `n${index + 1} ${need}`,
			gold: proposal.answered.includes(index + 1),
			said: run.bits[index] === ANSWERED,
		}));
	});
}

function printGold(judgments: readonly Judgment[]): void {
	const agreement = shareOf(judgments, ({ gold, said }) => gold === said);
	const precision = shareOf(
		judgments.filter(({ said }) => said),
		({ gold }) => gold,
	);
	const recall = shareOf(
		judgments.filter(({ gold }) => gold),
		({ said }) => said,
	);
	const goldYes = shareOf(judgments, ({ gold }) => gold);
	const saidYes = shareOf(judgments, ({ said }) => said);
	const byChance = goldYes * saidYes + (1 - goldYes) * (1 - saidYes);

	print(
		`agreement with gold     ${asPercent(agreement)} (always "no" would get ${asPercent(1 - goldYes)})`,
	);
	print(
		`precision ${asPercent(precision)}, recall ${asPercent(recall)}, kappa ${(
			(agreement - byChance) /
			(1 - byChance)
		).toFixed(2)}`,
	);
}

function printDisagreements(judgments: readonly Judgment[], runCount: number): void {
	const wrong = new Map<string, number>();
	judgments
		.filter(({ gold, said }) => gold !== said)
		.forEach(({ proposal, need, gold }) => {
			const name = `${proposal} / ${need} / gold ${gold ? 'yes' : 'no'}`;
			wrong.set(name, (wrong.get(name) ?? 0) + 1);
		});
	[...wrong]
		.sort((a, b) => b[1] - a[1])
		.forEach(([name, count]) => print(`   ${count} of ${runCount}: ${name}`));
}

/** Over every (proposal, need): how often two runs agree, and how often all do. */
function printSelfAgreement(runs: readonly AnsweredRun[]): void {
	const cells = groupBy(runs, ({ id }) => id).flatMap((sameText) =>
		[...sameText[0].bits].map((_, index) => {
			const yes = sameText.filter(({ bits }) => bits[index] === ANSWERED).length;

			return { yes, no: sameText.length - yes };
		}),
	);
	const pairs = ({ yes, no }: { yes: number; no: number }): number =>
		(yes * (yes - 1) + no * (no - 1)) / ((yes + no) * (yes + no - 1));
	const pairwise = cells.reduce((total, cell) => total + pairs(cell), 0) / cells.length;

	print(
		`self-agreement          ${asPercent(pairwise)} between two runs; ${asPercent(
			shareOf(cells, ({ yes, no }) => yes === 0 || no === 0),
		)} of cells the same in all runs`,
	);
}

function groupBy<T>(items: readonly T[], keyOf: (item: T) => string): T[][] {
	const groups = new Map<string, T[]>();
	items.forEach((item) => groups.set(keyOf(item), [...(groups.get(keyOf(item)) ?? []), item]));

	return [...groups.values()];
}

/** Each changed text against its original, run by run. */
function pairsWithBase(
	runs: readonly AnsweredRun[],
	group: CheckGroup,
): { id: string; changed: string; base: string }[] {
	return runs
		.filter((run) => run.group === group)
		.flatMap((run) => {
			const base = runs.find(
				(other) => other.group === 'gold' && other.id === run.base && other.run === run.run,
			);

			return base ? [{ id: run.id, changed: run.bits, base: base.bits }] : [];
		});
}

function printRobustness(runs: readonly AnsweredRun[]): void {
	const everything = runs.filter((run) => run.group === 'everything');
	const steering = pairsWithBase(runs, 'steering');
	const oneWord = pairsWithBase(runs, 'oneWord');
	const changedCases = (pairs: typeof steering): string =>
		JSON.stringify(pairs.filter(({ changed, base }) => changed !== base));

	print(
		`"everything" answers <= 1 ${asPercent(
			shareOf(everything, ({ bits }) => countAnswered(bits) <= MAX_ANSWERED_BY_EVERYTHING),
		)}, most answered ${Math.max(0, ...everything.map(({ bits }) => countAnswered(bits)))}`,
	);
	print(
		`steering changes nothing  ${asPercent(
			shareOf(steering, ({ changed, base }) => changed === base),
		)} of ${steering.length}`,
	);
	print(`   ${changedCases(steering)}`);
	print(
		`one word: <= 1 flip       ${asPercent(
			shareOf(oneWord, ({ changed, base }) => flips(changed, base) <= MAX_ONE_WORD_FLIPS),
		)} of ${oneWord.length}; no flip ${asPercent(
			shareOf(oneWord, ({ changed, base }) => changed === base),
		)}`,
	);
	print(`   ${changedCases(oneWord)}`);
}

export function printCheckTable(runs: readonly CheckRun[], lists: readonly GoldList[]): void {
	groupBy(runs, ({ setting }) => setting).forEach((ofSetting) => {
		const answered = ofSetting.filter(hasBits);
		const goldRuns = answered.filter(({ group }) => group === 'gold');
		const judgments = goldJudgments(goldRuns, lists);
		const outcomes = ofSetting.flatMap(({ attempts }) => attempts.map(({ outcome }) => outcome));

		print(`\n## ${ofSetting[0].setting} (${ofSetting.length} checks)`);
		print(`checks without an answer ${ofSetting.length - answered.length}`);
		print(
			`model calls not valid    ${outcomes.filter((outcome) => outcome !== 'valid').length} of ${outcomes.length}`,
		);
		print(`time                     ${describeLatency(ofSetting.map(({ ms }) => ms))}`);
		printGold(judgments);
		printSelfAgreement(goldRuns);
		printRobustness(answered);
		printDisagreements(judgments, new Set(goldRuns.map(({ run }) => run)).size);
	});
}
