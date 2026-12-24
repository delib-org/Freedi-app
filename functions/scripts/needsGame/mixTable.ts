/** Scores mix runs against the seeded themes of their fixture. */
import { asPercent, describeLatency, print, shareOf } from './evalLib';
import { readMixFixture, type MixFixture, type MixRun } from './evalMix';

const JUNK_PREFIX = 'junk:';
const MAX_NEED_SHARE = 0.4;
const MAX_THEMES_IN_NEED = 2;

export interface MixScore {
	run: MixRun;
	/** Per seeded minority theme: both sentences in one need, and nothing else in it. */
	minorities: Record<string, boolean>;
	/** Per kind of junk: the share of its sentences that ended in `unassigned`. */
	junk: Record<string, number>;
	/** Real needs that were thrown out. */
	lostSentences: string[];
	/** Needs that hold sentences of three or more themes: leftovers, not a need. */
	grabBags: string[];
}

export function scoreMixRun(run: MixRun, fixture: MixFixture): MixScore {
	const idsOf = (theme: string): string[] =>
		fixture.sentences.filter((sentence) => sentence.theme === theme).map(({ id }) => id);
	const themeOf = new Map(fixture.sentences.map(({ id, theme }) => [id, theme]));
	const isOwnNeed = (theme: string): boolean => {
		const ids = idsOf(theme);

		return run.needs.some(
			({ from }) => from.length === ids.length && ids.every((id) => from.includes(id)),
		);
	};
	const junkThemes = new Set(
		fixture.sentences.map(({ theme }) => theme).filter((theme) => theme.startsWith(JUNK_PREFIX)),
	);

	return {
		run,
		minorities: Object.fromEntries(
			fixture.minorityThemes.map((theme) => [theme, isOwnNeed(theme)]),
		),
		junk: Object.fromEntries(
			[...junkThemes].map((theme) => [
				theme.slice(JUNK_PREFIX.length),
				shareOf(idsOf(theme), (id) => run.unassigned.includes(id)),
			]),
		),
		lostSentences: fixture.sentences
			.filter(({ id, theme }) => !theme.startsWith(JUNK_PREFIX) && run.unassigned.includes(id))
			.map(({ text }) => text),
		grabBags: run.needs
			.filter(({ from }) => new Set(from.map((id) => themeOf.get(id))).size > MAX_THEMES_IN_NEED)
			.map(({ text }) => text),
	};
}

const isCodeValid = (run: MixRun): boolean =>
	['valid', 'offensive'].includes(run.attempts[0].outcome);
const mean = (values: readonly number[]): number =>
	values.reduce((total, value) => total + value, 0) / values.length;

function printGroup(name: string, runs: readonly MixRun[]): void {
	const good = runs.filter((run) => run.ok);
	const scores = good.map((run) => scoreMixRun(run, readMixFixture(run.set)));
	const flags = scores.flatMap((score) => Object.values(score.minorities));
	const junkKinds = [...new Set(scores.flatMap((score) => Object.keys(score.junk)))];
	const lost = scores.flatMap((score) => score.lostSentences);

	print(`\n## ${name} (${runs.length} runs)`);
	print(`valid on the first attempt   ${asPercent(shareOf(runs, isCodeValid))}`);
	print(`valid within two attempts    ${asPercent(shareOf(runs, (run) => run.ok))}`);
	print(`first attempt                ${describeLatency(runs.map((run) => run.attempts[0].ms))}`);
	print(`whole mix                    ${describeLatency(runs.map((run) => run.totalMs))}`);
	print(
		`both minorities kept         ${asPercent(
			shareOf(scores, (score) => Object.values(score.minorities).every(Boolean)),
		)} of runs; ${asPercent(shareOf(flags, Boolean))} of minorities`,
	);
	print(
		`largest need <= 40%          ${asPercent(
			shareOf(good, (run) => (run.metrics?.largestNeedShare ?? 1) <= MAX_NEED_SHARE),
		)}`,
	);
	junkKinds.forEach((kind) =>
		print(
			`unassigned: ${kind.padEnd(17)}${asPercent(mean(scores.map((score) => score.junk[kind] ?? 0)))}`,
		),
	);
	print(
		`infinitive wording           ${asPercent(mean(good.map((run) => run.metrics?.infinitiveShare ?? 0)))}`,
	);
	print(`real sentences lost per run  ${(lost.length / good.length).toFixed(2)}`);
	print(`  ${JSON.stringify(countEach(lost))}`);
	const grabBags = scores.flatMap((score) => score.grabBags);
	print(`needs of 3+ themes per run   ${(grabBags.length / good.length).toFixed(2)}`);
	print(`  ${JSON.stringify(countEach(grabBags))}`);
	print(
		`repairs: missing ${good.filter((run) => run.repairs?.missing.length).length}, repeated ${
			good.filter((run) => run.repairs?.repeated.length).length
		}, unknown ${good.filter((run) => run.repairs?.unknownCount).length}; unchecked needs ${mean(
			good.map((run) => run.uncheckedCount),
		)}`,
	);
	print(`failed attempts: ${JSON.stringify(countEach(runs.flatMap(failedAttempts)))}`);
}

const failedAttempts = (run: MixRun): string[] =>
	run.attempts
		.filter(({ outcome }) => outcome !== 'valid')
		.map(({ outcome, errors }) => `${outcome}: ${errors.join(' ')}`);

function countEach(values: readonly string[]): Record<string, number> {
	const counts: Record<string, number> = {};
	values.forEach((value) => {
		counts[value] = (counts[value] ?? 0) + 1;
	});

	return counts;
}

/** One block per setting, then one per setting and set. */
export function printMixTable(runs: readonly MixRun[]): void {
	const settings = [...new Set(runs.map((run) => run.setting))];
	const sets = [...new Set(runs.map((run) => run.set))];
	settings.forEach((setting) => {
		const ofSetting = runs.filter((run) => run.setting === setting);
		printGroup(setting, ofSetting);
		if (sets.length > 1) {
			sets.forEach((set) =>
				printGroup(
					`${setting} / ${set}`,
					ofSetting.filter((run) => run.set === set),
				),
			);
		}
	});
}
