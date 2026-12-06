import { ActivityType, type StudioProcessActivityRef } from '@freedi/shared-types';
import type { ActivityUrlResolver } from '@freedi/event-core';
import type { ProcessTool } from '@freedi/shared-types';
import { classLinks, tablesLinks } from '@/utils/activityLinks';

/**
 * Where one activity of a stage is run, read and shown. Pure: the resolver and
 * the base URLs come in as arguments, so the rows and their tests share it.
 */

const ACTIVITY_TYPE_OF_TOOL: Partial<Record<ProcessTool, ActivityType>> = {
	sign: ActivityType.signDocument,
	massConsensus: ActivityType.massConsensus,
	join: ActivityType.join,
	main: ActivityType.question,
};

/** The screen the person running the activity uses, in its own app (a new tab). */
export function adminHrefOf(
	ref: StudioProcessActivityRef,
	tool: ProcessTool,
	resolver: ActivityUrlResolver,
): string | null {
	if (ref.kind === 'tableAssignment') return tablesLinks(ref.tableAssignmentId).admin;
	if (ref.kind === 'survey') return resolver.getSurveyLinks(ref.surveyId).admin.href;
	if (tool === 'class') return classLinks(ref.statementId).admin;

	const type = ACTIVITY_TYPE_OF_TOOL[tool];

	return type ? (resolver.getAdminLink(type, ref.statementId)?.href ?? null) : null;
}

/** Studio's own screens for an activity: the live run (a Join session) and the results (a survey). */
export function studioHrefsOf(
	ref: StudioProcessActivityRef,
	tool: ProcessTool,
	processHref: string,
): { run?: string; results?: string } {
	if (ref.kind === 'survey') return { results: `${processHref}/results/${ref.activityId}` };
	if (ref.kind === 'statement' && tool === 'join') {
		return { run: `${processHref}/run/${ref.activityId}` };
	}

	return {};
}
