/**
 * Privacy-preserving export builder (server-side).
 *
 * Reads all source data with the Admin SDK — every option, every user's raw
 * evaluations, and every user's demographic answers — then aggregates and
 * applies k-anonymity suppression BEFORE returning. The raw per-user data never
 * leaves the server; the client receives only the anonymized aggregate.
 *
 * Covers the question and every sub-question beneath it. The client's
 * `src/utils/privacyExportUtils.ts` is a fallback for a question without
 * sub-questions only; it refuses the rest instead of returning an empty file.
 */

import { getFirestore } from 'firebase-admin/firestore';
import {
	Statement,
	StatementType,
	Evaluation,
	UserDemographicQuestionType,
	resolveViewCount,
} from '@freedi/shared-types';
import type { CounterProgress } from '@freedi/shared-types';
import { readQuestionTree, type QuestionTreeNode } from '../utils/questionTree';
import { declaredPopulationOf } from '../evaluation/resolveQuestionPopulation';
import { isMemberlessTheme } from '../synthesis/pipeline/hideEmptyThemes';
import { PRIVACY_CONFIG, generatePrivacyNotice } from './kAnonymity';
import {
	STATS_NOTES,
	buildOptionSummary,
	groupEvaluationsByStatement,
	indexOptions,
	isDerivedStatement,
} from './optionStats';
import {
	fetchAllDemographicAnswers,
	fetchDemographicQuestions,
	fetchEvaluations,
	fetchOutsideSourceEvaluations,
	fetchProgress,
	loadParentStatement,
	loadTopStatement,
} from './loaders';
import { buildDemographicBreakdowns, buildDemographicStats, mapQuestionType } from './demographics';
import { buildActivityOverTime, type CastVote } from './timeline';
import { secureShuffle } from './shuffle';
import {
	PrivacyPreservingExportData,
	PrivacyExportMetadata,
	ParticipationSummary,
	AnonymizedEvaluation,
	QuestionSummary,
	ExportDemographicScope,
} from './types';

/**
 * Build participation funnel summary: entered → suggested → evaluated, for
 * one question or for several together (each person counted once).
 * `recordedViews` is the number of people known to have opened it.
 */
function buildParticipationSummary(
	options: Statement[],
	evaluations: Evaluation[],
	recordedViews: number | undefined,
): ParticipationSummary {
	const suggesters = new Set(
		options
			.filter((o) => !isDerivedStatement(o))
			.map((o) => o.creatorId || o.creator?.uid)
			.filter((id): id is string => !!id),
	);
	const evaluators = new Set(
		evaluations.map((e) => e.evaluator?.uid).filter((id): id is string => !!id),
	);
	const allEvaluators = new Set(evaluations.map((e) => e.evaluatorId).filter(Boolean));
	const totalParticipants = new Set([...suggesters, ...allEvaluators]).size;

	const enteredCount =
		recordedViews !== undefined ? Math.max(recordedViews, totalParticipants) : null;

	return {
		enteredCount,
		suggestedCount: suggesters.size,
		evaluatedCount: evaluators.size,
		totalParticipants,
	};
}

function buildAnonymizedEvaluations(
	evaluations: Evaluation[],
	options: Statement[],
): AnonymizedEvaluation[] {
	const optionMap = new Map(options.map((o) => [o.statementId, o.statement]));
	const rows = evaluations.map((evaluation) => ({
		statementId: evaluation.statementId,
		statementText: optionMap.get(evaluation.statementId) ?? 'Unknown',
		evaluationValue: evaluation.evaluation,
	}));

	// Evaluations arrive in doc-id order (`${uid}--${statementId}`), i.e. grouped
	// by person. Shuffled so no one's ballot can be re-linked from row order.
	return secureShuffle(rows);
}

function isExportedOption(statement: Statement): boolean {
	return (
		statement.statementType === StatementType.option ||
		statement.statementType === StatementType.synthesis
	);
}

/** One question of the tree with what was read for it. */
interface QuestionData {
	node: QuestionTreeNode;
	options: Statement[];
	evaluations: Evaluation[];
	votes: CastVote[];
	recordedViews: number | undefined;
	stakeholderCount: number | undefined;
}

function participantSuggestions(options: Statement[]): Statement[] {
	return options.filter((option) => !isDerivedStatement(option));
}

function buildQuestionSummary(data: QuestionData, k: number, splitAt?: number): QuestionSummary {
	const { question, depth } = data.node;

	return {
		statementId: question.statementId,
		parentId: question.parentId,
		depth,
		statementText: question.statement,
		createdAt: question.createdAt,
		hide: question.hide === true,
		optionCount: data.options.length,
		participation: buildParticipationSummary(data.options, data.evaluations, data.recordedViews),
		...(data.stakeholderCount !== undefined ? { stakeholderCount: data.stakeholderCount } : {}),
		activity: buildActivityOverTime({
			votes: data.votes,
			suggestions: participantSuggestions(data.options),
			k,
			splitAt,
		}),
	};
}

/** Read the question tree and sort everything read under the question it belongs to. */
async function loadQuestions(root: Statement): Promise<{
	questions: QuestionData[];
	childIds: Set<string>;
	skippedEmptyThemes: number;
}> {
	const tree = await readQuestionTree(getFirestore(), root);
	const questionIds = tree.map((node) => node.question.statementId);
	const [{ evaluations, votes }, progress, topStatement] = await Promise.all([
		fetchEvaluations(questionIds),
		fetchProgress(questionIds),
		loadTopStatement(root),
	]);
	const top = topStatement ?? root;
	// `evaluations` and `votes` are parallel lists: same evaluation, same index.
	const rowsByQuestion = new Map<string, { evaluations: Evaluation[]; votes: CastVote[] }>(
		questionIds.map((id) => [id, { evaluations: [], votes: [] }]),
	);
	evaluations.forEach((evaluation, index) => {
		const rows = rowsByQuestion.get(evaluation.parentId);
		rows?.evaluations.push(evaluation);
		rows?.votes.push(votes[index]);
	});

	let skippedEmptyThemes = 0;
	const questions = tree.map((node): QuestionData => {
		const { question, children } = node;
		const allOptions = children.filter(isExportedOption);
		// Memberless themes are pipeline leftovers: never exported, hidden or not.
		const options = allOptions.filter((option) => !isMemberlessTheme(option));
		skippedEmptyThemes += allOptions.length - options.length;

		return {
			node,
			options,
			evaluations: rowsByQuestion.get(question.statementId)?.evaluations ?? [],
			votes: rowsByQuestion.get(question.statementId)?.votes ?? [],
			recordedViews: resolveViewCount(
				progress.get(question.statementId) as CounterProgress,
				question,
			),
			stakeholderCount: declaredPopulationOf(question, top),
		};
	});

	return {
		questions,
		childIds: new Set(tree.flatMap((node) => node.children.map((child) => child.statementId))),
		skippedEmptyThemes,
	};
}

function groupVotesByStatement(votes: CastVote[]): Map<string, CastVote[]> {
	const byStatement = new Map<string, CastVote[]>();
	for (const vote of votes) {
		const list = byStatement.get(vote.statementId);
		if (list) list.push(vote);
		else byStatement.set(vote.statementId, [vote]);
	}

	return byStatement;
}

/** The most people known to have opened any one question of the tree. */
function mostRecordedViews(questions: QuestionData[]): number | undefined {
	const views = questions
		.map((question) => question.recordedViews)
		.filter((count): count is number => count !== undefined);

	return views.length > 0 ? Math.max(...views) : undefined;
}

export interface BuildPrivacyExportParams {
	statementId: string;
	kAnonymityThreshold?: number;
	/** Epoch ms: also count evaluations and suggestions before and from this moment. */
	splitAt?: number;
}

/**
 * Build the complete privacy-preserving export payload for one question and
 * every sub-question beneath it. Options and votes sit under the question they
 * belong to, so a question split into sub-questions has none of its own. All
 * reads use the Admin SDK, so the option list and evaluations are always
 * complete and mutually consistent.
 */
export async function buildPrivacyExport(
	params: BuildPrivacyExportParams,
): Promise<PrivacyPreservingExportData> {
	const { statementId, splitAt } = params;
	const kThreshold = params.kAnonymityThreshold ?? PRIVACY_CONFIG.K_ANONYMITY_THRESHOLD;

	const parentStatement = await loadParentStatement(statementId);
	const {
		questions: questionData,
		childIds,
		skippedEmptyThemes,
	} = await loadQuestions(parentStatement);

	const options = questionData.flatMap((question) => question.options);
	const evaluations = questionData.flatMap((question) => question.evaluations);
	const votes = questionData.flatMap((question) => question.votes);
	const exportedIds = new Set(options.map((o) => o.statementId));
	const exportedEvaluations = evaluations.filter((e) => exportedIds.has(e.statementId));

	const [questions, outsideEvaluations] = await Promise.all([
		fetchDemographicQuestions(
			questionData.map(({ node }) => node.question.statementId),
			parentStatement.topParentId,
		),
		fetchOutsideSourceEvaluations(options, childIds),
	]);
	const answers = await fetchAllDemographicAnswers(
		questions.map((q) => q.userQuestionId).filter((id): id is string => !!id),
	);

	const demographicStats = buildDemographicStats(questions, answers);
	const byStatement = groupEvaluationsByStatement([...evaluations, ...outsideEvaluations]);
	const votesByStatement = groupVotesByStatement(votes);
	const optionsById = indexOptions(options);
	const optionSummaries = questionData.flatMap(({ options: own, stakeholderCount }) =>
		own.map((option) =>
			buildOptionSummary(option, {
				byStatement,
				votesByStatement,
				stakeholderCount,
				optionsById,
				k: kThreshold,
				splitAt,
			}),
		),
	);
	const { breakdowns, suppressedCount } = buildDemographicBreakdowns(
		optionSummaries,
		exportedEvaluations,
		questions,
		answers,
		kThreshold,
	);
	const anonymizedEvaluations = buildAnonymizedEvaluations(exportedEvaluations, options);
	// Participation counts people, so every vote cast under a question counts.
	const participation = buildParticipationSummary(
		options,
		evaluations,
		mostRecordedViews(questionData),
	);

	const uniqueRespondents = new Set(answers.map((a) => a.userId)).size;
	const stakeholderCount = questionData[0].stakeholderCount;

	const metadata: PrivacyExportMetadata = {
		exportedAt: new Date().toISOString(),
		exportFormat: 'json',
		appVersion: '1.0.0',
		totalRecords: options.length,
		kAnonymityThreshold: kThreshold,
		suppressedGroupCount: suppressedCount,
		totalEvaluators: participation.evaluatedCount,
		totalDemographicRespondents: uniqueRespondents,
		questionCount: questionData.length,
		includesHidden: true,
		skippedEmptyThemes,
		...(stakeholderCount !== undefined ? { stakeholderCount } : {}),
		fpcApplied: questionData.some((question) => question.stakeholderCount !== undefined),
	};

	return {
		metadata,
		parentStatement: {
			statementId: parentStatement.statementId,
			statementText: parentStatement.statement,
			description: parentStatement.paragraphs?.[0]?.content,
		},
		participation,
		activity: buildActivityOverTime({
			votes,
			suggestions: participantSuggestions(options),
			k: kThreshold,
			splitAt,
		}),
		questions: questionData.map((question) => buildQuestionSummary(question, kThreshold, splitAt)),
		demographicQuestions: questions
			.filter(
				(q) =>
					q.type === UserDemographicQuestionType.radio ||
					q.type === UserDemographicQuestionType.checkbox,
			)
			.map((q) => ({
				questionId: q.userQuestionId ?? '',
				questionText: q.question,
				questionType: mapQuestionType(q.type),
				options: q.options?.map((o) => o.option) ?? [],
				scope: (q.scope ?? 'statement') as ExportDemographicScope,
			})),
		demographicStats,
		optionEvaluations: optionSummaries,
		demographicBreakdowns: breakdowns,
		anonymizedEvaluations,
		privacyNotice: generatePrivacyNotice(kThreshold, suppressedCount),
		statsNotes: STATS_NOTES,
	};
}
