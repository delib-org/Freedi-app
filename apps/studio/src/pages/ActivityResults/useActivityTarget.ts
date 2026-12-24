import { useMemo } from 'react';
import {
	stageTools,
	toolOfStatement,
	type ProcessTool,
	type Statement,
	type StudioProcess,
	type StudioProcessActivityRef,
} from '@freedi/shared-types';
import { useOrg } from '@/org/OrgContext';
import { useOrgActivity, useStatementsByIds } from '@/db/orgActivities';
import { useProcess } from '@/db/process';
import { statementTool } from '@/db/processActivities';

/**
 * What the Results screen reads: the questions of one activity, in order, the
 * tool the activity runs on (its default lens), and a title. Found from the
 * process's own reference first; an old bookmark (a survey link record, or a
 * bare question id) still resolves the way the previous screen did.
 */

export interface ActivityTarget {
	questionIds: string[];
	questions: Statement[];
	tool: ProcessTool;
	title: string;
	/** Tables registrations hold sign-ups, not answers. */
	hasAnswers: boolean;
	/** The stage's reference; absent for an old bookmark found through a link record. */
	ref?: StudioProcessActivityRef;
}

export interface ActivityTargetState {
	target: ActivityTarget | null;
	loading: boolean;
	notFound: boolean;
}

function findRef(
	process: StudioProcess | null,
	activityId: string,
): { ref: StudioProcessActivityRef; stageTool: ProcessTool } | undefined {
	for (const stage of process?.stages ?? []) {
		const ref = stage.activities.find((candidate) => candidate.activityId === activityId);
		if (ref) return { ref, stageTool: stageTools(stage)[0] ?? 'outside' };
	}

	return undefined;
}

function questionIdsOfRef(ref: StudioProcessActivityRef): string[] {
	if (ref.kind === 'survey') return ref.questionIds.length ? ref.questionIds : [ref.statementId];
	if (ref.kind === 'statement') return [ref.statementId];

	return [];
}

export function useActivityTarget(
	orgId: string,
	processId: string,
	activityId: string,
): ActivityTargetState {
	const { canManage } = useOrg();
	const { data: process, loading: processLoading } = useProcess(orgId, processId, canManage);
	const { data: link, loading: linkLoading } = useOrgActivity(orgId, activityId);
	const found = useMemo(() => findRef(process, activityId), [process, activityId]);

	const questionIds = useMemo(() => {
		if (found) return questionIdsOfRef(found.ref);

		return link?.surveyQuestionIds ?? [activityId];
	}, [found, link, activityId]);
	const { data: questions, loading: questionsLoading } = useStatementsByIds(questionIds);

	const loading = processLoading || linkLoading || questionsLoading;
	const target = useMemo<ActivityTarget | null>(() => {
		if (found) {
			const first = questions.find((q) => q.statementId === questionIds[0]);

			return {
				questionIds,
				questions,
				tool: statementTool(found.ref, first, found.stageTool),
				title: found.ref.title || first?.statement || '',
				hasAnswers: found.ref.kind !== 'tableAssignment',
				ref: found.ref,
			};
		}
		if (questions.length === 0 && !link) return null;
		const first = questions[0];
		const tool: ProcessTool = link?.surveyId
			? 'massConsensus'
			: first
				? toolOfStatement(first)
				: 'main';

		return {
			questionIds,
			questions,
			tool,
			title: link?.surveyTitle?.trim() || link?.statementTitle || first?.statement || '',
			hasAnswers: true,
		};
	}, [found, link, questions, questionIds]);

	return { target, loading, notFound: !loading && target === null };
}
