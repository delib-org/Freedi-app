/**
 * Per-option statistics for the privacy-preserving export.
 *
 * Every option gets its DIRECT stats (evaluations whose statementId is the
 * option). A derived option (`isCluster`) also gets MERGED stats: one vote per
 * user across the option and its member options, computed by the same
 * aggregator that writes the cluster's score shown in the app, so the export
 * matches the screen.
 */

import {
	Evaluation,
	Statement,
	StatementType,
	calcAgreement,
	calcAgreementIndex,
} from '@freedi/shared-types';
import { computeClusterEvaluationFromRawEvals } from '../condensation/aggregation';
import { buildClusterTree, collectTreeIds } from '../condensation/clusterTree';
import { calculateEvaluationStats } from './kAnonymity';
import { buildActivityOverTime, type CastVote } from './timeline';
import { DerivedPipeline, MergedOptionStats, OptionEvaluationSummary } from './types';

/** Explains `statsMethod` and the merged columns; emitted as `statsNotes`. */
export const STATS_NOTES =
	'Direct stats (totalEvaluators, averageEvaluation, proCount, conCount, neutralCount, sumEvaluations, agreement, agreementIndex) ' +
	'count the evaluations whose statementId is this option. ' +
	"Options with statsMethod 'direct+merged' are derived (a synthesis or a theme) and also carry merged* fields: " +
	"one vote per user across the option and its member options, as shown in the app — the user's direct vote on the " +
	'derived option wins, otherwise the average of their votes on its members; members that are themselves derived ' +
	'(a synthesis inside a theme) are resolved the same way, level by level. ' +
	"Themes are not voted on directly: a theme's numbers are roll-ups of its members and its agreement is indicative only. " +
	'When metadata.fpcApplied is true, agreement uses the finite-population correction with N = metadata.stakeholderCount ' +
	'(a question with its own N carries it in questions[].stakeholderCount). ' +
	'LEVELS: the export covers the question and every sub-question beneath it, at any depth; metadata.totalEvaluators, participation and activity ' +
	'count each person once across all of them, and participation.enteredCount is a lower bound (the most-viewed question of the tree). ' +
	'questions[] lists each question with its depth, hide flag, optionCount and its own participation and activity, without its sub-questions. ' +
	'OPTION FIELDS: parentId is the question the option answers; createdAt is in milliseconds since the Unix epoch; hide marks a hidden option. ' +
	'consensus is the stored score shown in the app, C_p = mean - t * SEM*, with SEM* = sqrt((sum(e^2) - sum(e)^2 / (n + k)) / (n + k - 1)) / sqrt(n + k), k = 2 and ' +
	't the one-sided 95% critical value of the t-distribution with n + k - 1 degrees of freedom; agreement is the same formula recomputed now from the direct votes. ' +
	'numberOfEvaluators, numberOfProEvaluators (evaluation > 0), numberOfConEvaluators (evaluation < 0) and standardDeviation (population, sqrt(sum(e^2) / n - mean^2)) ' +
	'are the figures shown in the app: merged for a derived option that is a cluster, direct otherwise; mergedStandardDeviation is the merged one. ' +
	'averageEvaluation is always the direct mean; for a cluster use mergedAverageEvaluation with numberOfEvaluators. ' +
	'TIMES: activity holds counts only, in UTC. An evaluation is counted when it was first cast; changing it later does not move it. ' +
	'evaluationPeriods are whole hours joined until at least k different people voted in the period (k = metadata.kAnonymityThreshold), so the counts are exact and add up to totalEvaluations; ' +
	'periodsWithheld is true when fewer than k people voted in all. suggestionsByHour counts the suggestions participants wrote, without derived options (suggestionsWithoutTime: old ones with no creation time, counted nowhere else). ' +
	'split appears when a moment was chosen for the export and gives the totals before it and from it on; like group sizes, these totals are shown even when small, never with evaluation values.';

/**
 * Back-compat provenance markers written by the synthesis pipeline via an
 * untyped cast, so they are absent from the Statement schema.
 */
interface LegacyDerivedFields {
	isSynthesis?: boolean;
	liveSynthOrigin?: string;
}

/**
 * Pipeline-derived statement detection. Mirrors `isDerivedStatement` in
 * `src/utils/derivedStatement.ts` so participation counts label the same set.
 */
export function isDerivedStatement(statement: Statement): boolean {
	const legacy = statement as Statement & LegacyDerivedFields;

	return (
		statement.isCluster === true ||
		!!statement.derivedByPipeline ||
		(Array.isArray(statement.integratedOptions) && statement.integratedOptions.length > 0) ||
		!!statement.synthesisRunId ||
		!!statement.synthesisMechanism ||
		!!legacy.liveSynthOrigin ||
		statement.statementType === StatementType.synthesis
	);
}

/** Mirrors `resolveDerivedPipeline` in `src/utils/derivedStatement.ts`. */
function resolveDerivedPipeline(statement: Statement): DerivedPipeline {
	if (statement.derivedByPipeline) return statement.derivedByPipeline as DerivedPipeline;
	if (statement.statementType === StatementType.synthesis) return 'synthesis';

	const legacy = statement as Statement & LegacyDerivedFields;
	if (typeof legacy.isSynthesis === 'boolean') {
		return legacy.isSynthesis ? 'synthesis' : 'topic-cluster';
	}

	return 'unknown-cluster';
}

/** Population standard deviation from the sums; undefined without votes. */
function standardDeviation(sum: number, sumSquared: number, n: number): number | undefined {
	if (n <= 0) return undefined;

	return Math.sqrt(Math.max(0, sumSquared / n - (sum / n) ** 2));
}

/** Evaluations grouped by the statement they were cast on. */
export function groupEvaluationsByStatement(evaluations: Evaluation[]): Map<string, Evaluation[]> {
	const byStatement = new Map<string, Evaluation[]>();
	for (const evaluation of evaluations) {
		const list = byStatement.get(evaluation.statementId);
		if (list) list.push(evaluation);
		else byStatement.set(evaluation.statementId, [evaluation]);
	}

	return byStatement;
}

/** Options keyed by statement id: the lookup the member trees are built from. */
export function indexOptions(options: Statement[]): Map<string, Statement> {
	return new Map(options.map((option) => [option.statementId, option]));
}

/** The cluster's member tree, expanded through the question's own options. */
function treeFor(option: Statement, optionsById: ReadonlyMap<string, Statement>) {
	return buildClusterTree(option.statementId, (id) =>
		id === option.statementId ? option : optionsById.get(id),
	);
}

/**
 * Statement ids whose evaluations feed some cluster's merged stats, including
 * the members of nested clusters (a synthesis inside a theme) found among the
 * question's options.
 */
export function mergedSourceIds(options: Statement[]): Set<string> {
	const optionsById = indexOptions(options);
	const ids = new Set<string>();
	for (const option of options) {
		if (option.isCluster !== true) continue;
		collectTreeIds(treeFor(option, optionsById)).forEach((id) => ids.add(id));
	}

	return ids;
}

/**
 * Merged stats for a cluster via the app's own aggregator. Agreement is
 * recomputed from the aggregator's sums with the question's N, so merged and
 * direct agreement use the same population; without N it equals the
 * aggregator's own value. `optionsById` lets nested members be expanded;
 * without it only the cluster's direct members are known.
 */
export function computeMergedStats(
	option: Statement,
	byStatement: Map<string, Evaluation[]>,
	stakeholderCount: number | undefined,
	optionsById: ReadonlyMap<string, Statement> = new Map(),
): MergedOptionStats {
	const clusterTree = treeFor(option, optionsById);
	const sourceEvals = collectTreeIds(clusterTree).flatMap((id) => byStatement.get(id) ?? []);
	const { evaluation } = computeClusterEvaluationFromRawEvals(sourceEvals, {
		clusterTree,
		targetPopulation: stakeholderCount,
	});
	const n = evaluation.numberOfEvaluators;
	const pro = evaluation.numberOfProEvaluators ?? 0;
	const con = evaluation.numberOfConEvaluators ?? 0;
	const sumSquared = evaluation.sumSquaredEvaluations ?? 0;

	return {
		mergedTotalEvaluators: n,
		mergedAverageEvaluation: evaluation.averageEvaluation ?? 0,
		mergedProCount: pro,
		mergedConCount: con,
		mergedNeutralCount: n - pro - con,
		mergedSumEvaluations: evaluation.sumEvaluations,
		mergedAgreement: calcAgreement(evaluation.sumEvaluations, sumSquared, n, stakeholderCount),
		mergedAgreementIndex: calcAgreementIndex(
			evaluation.sumEvaluations,
			sumSquared,
			n,
			stakeholderCount,
		),
		mergedStandardDeviation: standardDeviation(evaluation.sumEvaluations, sumSquared, n),
	};
}

/** What an option's summary needs beyond the option itself. */
export interface OptionSummaryContext {
	byStatement: Map<string, Evaluation[]>;
	/** Direct votes with the time each was cast, by option. */
	votesByStatement: ReadonlyMap<string, CastVote[]>;
	stakeholderCount: number | undefined;
	optionsById: ReadonlyMap<string, Statement>;
	k: number;
	splitAt?: number;
}

/** One option's summary: direct stats, and merged stats for a cluster. */
export function buildOptionSummary(
	option: Statement,
	context: OptionSummaryContext,
): OptionEvaluationSummary {
	const { byStatement, votesByStatement, stakeholderCount, optionsById, k, splitAt } = context;
	const direct = byStatement.get(option.statementId) ?? [];
	const stats = calculateEvaluationStats(direct.map((e) => e.evaluation));
	const derived = isDerivedStatement(option);
	const isCluster = option.isCluster === true;
	const n = stats.evaluatorCount;
	const { sumEvaluations, sumSquaredEvaluations } = stats;
	const merged = isCluster
		? computeMergedStats(option, byStatement, stakeholderCount, optionsById)
		: undefined;

	return {
		statementId: option.statementId,
		statementText: option.statement,
		parentId: option.parentId,
		createdAt: option.createdAt,
		consensus: option.evaluation?.agreement ?? option.consensus ?? 0,
		numberOfEvaluators: merged?.mergedTotalEvaluators ?? n,
		numberOfProEvaluators: merged?.mergedProCount ?? stats.proCount,
		numberOfConEvaluators: merged?.mergedConCount ?? stats.conCount,
		standardDeviation: merged
			? merged.mergedStandardDeviation
			: standardDeviation(sumEvaluations, sumSquaredEvaluations, n),
		totalEvaluators: n,
		averageEvaluation: stats.averageEvaluation,
		proCount: stats.proCount,
		conCount: stats.conCount,
		neutralCount: stats.neutralCount,
		sumEvaluations,
		agreement: calcAgreement(sumEvaluations, sumSquaredEvaluations, n, stakeholderCount),
		agreementIndex: calcAgreementIndex(sumEvaluations, sumSquaredEvaluations, n, stakeholderCount),
		hide: option.hide === true,
		isDerived: derived,
		isCluster: option.isCluster,
		derivedByPipeline: derived ? resolveDerivedPipeline(option) : undefined,
		integratedOptions: derived ? option.integratedOptions : undefined,
		statsMethod: isCluster ? 'direct+merged' : 'direct',
		...merged,
		activity: buildActivityOverTime({
			votes: votesByStatement.get(option.statementId) ?? [],
			k,
			splitAt,
		}),
	};
}
