import {
	getActivityType,
	getActivityDef,
	isActivityStatement,
	statementRunState,
	getSignDocumentSettings,
	toDocumentRunState,
	type ActivityRunState,
	type ActivityTypeDef,
	type SignDocumentRunSettings,
	type Statement,
	ActivityType,
} from '@freedi/shared-types';
import type { ActivityLink, ActivityUrlResolver } from './activityUrls';

// The run-state logic lives in shared-types (the server shares it); re-exported
// here so every existing consumer keeps its import.
export { getSignDocumentSettings, toDocumentRunState };
export type { ActivityRunState, SignDocumentRunSettings };

/**
 * Event Control Center — activity derivation (framework-agnostic).
 *
 * Turns an event's anchor group + its direct child Statements into a unified,
 * ordered activity list. Pure read layer: no writes, no new documents — the
 * Event is an optional index over the existing Statement subtree.
 */

export interface DerivedActivity {
	statementId: string;
	title: string;
	order: number;
	type: ActivityType;
	def: ActivityTypeDef;
	runState: ActivityRunState;
	participant: ActivityLink | null;
	admin: ActivityLink | null;
	/** Mass-Consensus survey wrapping this question (set up from Studio), if any. */
	surveyId?: string;
}

function toActivity(statement: Statement, resolver: ActivityUrlResolver): DerivedActivity {
	const type = getActivityType(statement);
	const def = getActivityDef(type);
	const runState = statementRunState(statement);

	const surveyId =
		type === ActivityType.massConsensus
			? statement.questionSettings?.massConsensusSurveyId
			: undefined;
	const surveyLinks = surveyId ? resolver.getSurveyLinks(surveyId) : null;

	return {
		statementId: statement.statementId,
		title: statement.statement,
		order: statement.order ?? 0,
		type,
		def,
		runState,
		surveyId,
		participant: surveyLinks
			? surveyLinks.participant
			: def.hasParticipantUrl
				? resolver.getParticipantLink(type, statement.statementId)
				: null,
		admin: surveyLinks
			? surveyLinks.admin
			: def.hasAdminUrl
				? resolver.getAdminLink(type, statement.statementId)
				: null,
	};
}

/**
 * Derive the ordered activity list for an event from the anchor group's direct
 * children. Only children that classify as a known activity are included.
 */
export function deriveActivities(
	children: Statement[],
	resolver: ActivityUrlResolver,
): DerivedActivity[] {
	return children
		.filter(isActivityStatement)
		.map((child) => toActivity(child, resolver))
		.sort((a, b) => a.order - b.order);
}
