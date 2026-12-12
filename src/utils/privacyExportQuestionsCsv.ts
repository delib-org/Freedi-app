/** CSV sections for the question tree and its activity over time. */

import type { ActivityOverTime, PrivacyPreservingExportData } from '@/types/privacyExport';

/**
 * Escape CSV value - handles commas, quotes, and newlines
 */
export function escapeCSV(value: string | number | undefined | null): string {
	if (value === null || value === undefined) {
		return '';
	}

	const stringValue = String(value);

	if (stringValue.includes(',') || stringValue.includes('"') || stringValue.includes('\n')) {
		return `"${stringValue.replace(/"/g, '""')}"`;
	}

	return stringValue;
}

/** One line per period / hour / split side of one series. */
function activityLines(
	scope: string,
	id: string,
	text: string,
	activity: ActivityOverTime | undefined,
): string[] {
	if (!activity) return [];
	const line = (kind: string, from: string, to: string, count: number | string): string =>
		[scope, escapeCSV(id), escapeCSV(text), kind, from, to, count].join(',');
	const { split } = activity;

	return [
		...activity.evaluationPeriods.map((p) => line('evaluations', p.from, p.to, p.evaluations)),
		...(activity.periodsWithheld
			? [line('evaluations (periods withheld)', '', '', activity.totalEvaluations)]
			: []),
		...(activity.suggestionsByHour ?? []).map((h) =>
			line('suggestions (hour)', h.hour, '', h.suggestions),
		),
		...(split
			? [
					line('evaluations before split', '', split.at, split.evaluationsBefore),
					line('evaluations after split', split.at, '', split.evaluationsAfter),
				]
			: []),
		...(split?.suggestionsBefore !== undefined && split.suggestionsAfter !== undefined
			? [
					line('suggestions before split', '', split.at, split.suggestionsBefore),
					line('suggestions after split', split.at, '', split.suggestionsAfter),
				]
			: []),
	];
}

/** The questions of the tree and the counts over time; empty for the client fallback. */
export function questionSections(data: PrivacyPreservingExportData): string[] {
	if (!data.questions) return [];
	const lines = [
		'# === QUESTIONS ===',
		'Question ID,Parent ID,Depth,Question Text,Hidden,Created At,Options,Entered,Suggested,Evaluated,Total Participants,Evaluations',
		...data.questions.map((question) =>
			[
				escapeCSV(question.statementId),
				escapeCSV(question.parentId),
				question.depth,
				escapeCSV(question.statementText),
				question.hide ? 'Yes' : 'No',
				question.createdAt,
				question.optionCount,
				question.participation.enteredCount ?? 'N/A',
				question.participation.suggestedCount,
				question.participation.evaluatedCount,
				question.participation.totalParticipants,
				question.activity.totalEvaluations,
			].join(','),
		),
		'',
		'# === ACTIVITY OVER TIME (UTC) ===',
		'Scope,ID,Text,Count Of,From,To,Count',
		...activityLines(
			'all',
			data.parentStatement.statementId,
			data.parentStatement.statementText,
			data.activity,
		),
		...data.questions.flatMap((question) =>
			activityLines('question', question.statementId, question.statementText, question.activity),
		),
		...data.optionEvaluations.flatMap((option) =>
			activityLines('option', option.statementId, option.statementText, option.activity),
		),
		'',
	];

	return lines;
}
