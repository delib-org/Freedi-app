/** Demographic statistics and per-option breakdowns, suppressed below k people. */

import {
	Evaluation,
	UserDemographicQuestion,
	UserDemographicQuestionType,
} from '@freedi/shared-types';
import { filterEvaluationsForPrivacy, generateSuppressionNote } from './kAnonymity';
import type { DemographicAnswer } from './loaders';
import {
	DemographicBreakdown,
	DemographicResponseStats,
	ExportDemographicQuestionType,
	OptionEvaluationSummary,
	OptionWithDemographics,
} from './types';

export function mapQuestionType(type: UserDemographicQuestionType): ExportDemographicQuestionType {
	switch (type) {
		case UserDemographicQuestionType.radio:
			return 'radio';
		case UserDemographicQuestionType.checkbox:
			return 'checkbox';
		default:
			return 'text';
	}
}

export function buildDemographicStats(
	questions: UserDemographicQuestion[],
	answers: DemographicAnswer[],
): DemographicResponseStats[] {
	return questions
		.filter(
			(q) =>
				q.type === UserDemographicQuestionType.radio ||
				q.type === UserDemographicQuestionType.checkbox,
		)
		.map((question) => {
			const questionAnswers = answers.filter((a) => a.userQuestionId === question.userQuestionId);

			const optionCounts = new Map<string, Set<string>>();
			question.options?.forEach((opt) => {
				optionCounts.set(opt.option, new Set());
			});

			questionAnswers.forEach((ans) => {
				const answerValues = ans.answer ? [ans.answer] : (ans.answerOptions ?? []);
				answerValues.forEach((val) => {
					if (optionCounts.has(val)) {
						optionCounts.get(val)?.add(ans.userId);
					}
				});
			});

			const totalRespondents = new Set(questionAnswers.map((a) => a.userId)).size;

			return {
				questionId: question.userQuestionId ?? '',
				questionText: question.question,
				responses: Array.from(optionCounts.entries()).map(([option, users]) => ({
					optionValue: option,
					respondentCount: users.size,
					percentage: totalRespondents > 0 ? Math.round((users.size / totalRespondents) * 100) : 0,
				})),
				totalRespondents,
			};
		});
}

export function buildDemographicBreakdowns(
	optionSummaries: OptionEvaluationSummary[],
	evaluations: Evaluation[],
	questions: UserDemographicQuestion[],
	answers: DemographicAnswer[],
	kThreshold: number,
): { breakdowns: OptionWithDemographics[]; suppressedCount: number } {
	let suppressedCount = 0;

	const userDemographics = new Map<string, Map<string, string[]>>();
	answers.forEach((ans) => {
		if (!userDemographics.has(ans.userId)) {
			userDemographics.set(ans.userId, new Map());
		}
		const answerValues = ans.answer ? [ans.answer] : (ans.answerOptions ?? []);
		userDemographics.get(ans.userId)?.set(ans.userQuestionId, answerValues);
	});

	const breakdowns: OptionWithDemographics[] = optionSummaries.map((optionSummary) => {
		const optionEvaluations = evaluations.filter(
			(e) => e.statementId === optionSummary.statementId,
		);
		const demographicBreakdowns: DemographicBreakdown[] = [];

		questions
			.filter(
				(q) =>
					q.type === UserDemographicQuestionType.radio ||
					q.type === UserDemographicQuestionType.checkbox,
			)
			.forEach((question) => {
				question.options?.forEach((opt) => {
					const matchingEvaluations: number[] = [];

					optionEvaluations.forEach((evaluation) => {
						const userAnswers = userDemographics.get(evaluation.evaluatorId);
						if (userAnswers) {
							const questionAnswers = userAnswers.get(question.userQuestionId ?? '');
							if (questionAnswers?.includes(opt.option)) {
								matchingEvaluations.push(evaluation.evaluation);
							}
						}
					});

					const privacyResult = filterEvaluationsForPrivacy(matchingEvaluations, kThreshold);

					if (!privacyResult.allowed && privacyResult.count > 0) {
						suppressedCount++;
					}

					demographicBreakdowns.push({
						questionId: question.userQuestionId ?? '',
						questionText: question.question,
						optionValue: opt.option,
						evaluatorCount: privacyResult.count,
						meetsKAnonymity: privacyResult.allowed,
						stats: privacyResult.stats
							? {
									averageEvaluation: privacyResult.stats.averageEvaluation,
									proCount: privacyResult.stats.proCount,
									conCount: privacyResult.stats.conCount,
									neutralCount: privacyResult.stats.neutralCount,
									sumEvaluations: privacyResult.stats.sumEvaluations,
								}
							: undefined,
						privacyNote:
							!privacyResult.allowed && privacyResult.count > 0
								? generateSuppressionNote(privacyResult.count, kThreshold)
								: undefined,
					});
				});
			});

		const option: Partial<OptionEvaluationSummary> = { ...optionSummary };
		delete option.activity;

		return {
			option: option as OptionWithDemographics['option'],
			demographicBreakdowns,
		};
	});

	return { breakdowns, suppressedCount };
}
