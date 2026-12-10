import { StatementType } from '../TypeEnums';
import { isClassLesson } from '../classroom/classPlanModel';
import type { Statement } from '../statement/StatementTypes';
import type { ProcessTool, StudioProcessRefKind } from '../studio/StudioProcess';
import { ActivityType, getActivityType } from './activityRegistry';

/**
 * Studio Process — tool registry.
 *
 * `ProcessTool` stands BESIDE `ActivityType`; `ActivityType` and
 * `ACTIVITY_REGISTRY` are not touched (they are exhaustive records switched on
 * in the main app, Studio and event-core).
 */
export interface ProcessToolDef {
	tool: ProcessTool;
	/** i18n key (the app translates by its English string). */
	labelKey: string;
	/** The app's own name, shown beside the label ("Document · Sign"). Empty = no app. */
	appName: string;
	/** What a stage on this tool may hold by reference. */
	refKinds: readonly StudioProcessRefKind[];
}

export const PROCESS_TOOL_REGISTRY: Record<ProcessTool, ProcessToolDef> = {
	sign: { tool: 'sign', labelKey: 'Document', appName: 'Sign', refKinds: ['statement'] },
	massConsensus: {
		tool: 'massConsensus',
		labelKey: 'Crowd survey',
		appName: 'Mass Consensus',
		refKinds: ['statement', 'survey'],
	},
	join: { tool: 'join', labelKey: 'Live session', appName: 'Join', refKinds: ['statement'] },
	class: { tool: 'class', labelKey: 'Live session', appName: 'Class', refKinds: ['statement'] },
	tables: {
		tool: 'tables',
		labelKey: 'Table registration',
		appName: 'Tables',
		refKinds: ['tableAssignment'],
	},
	main: { tool: 'main', labelKey: 'Discussion', appName: 'Freedi', refKinds: ['statement'] },
	outside: { tool: 'outside', labelKey: 'Outside the apps', appName: '', refKinds: [] },
};

/**
 * The tool a statement runs on. Order matters: a Class lesson is a question
 * too, and a Sign document may be an option/agreement flagged `isDocument`.
 */
export function toolOfStatement(statement: Statement): ProcessTool {
	if (isClassLesson(statement)) return 'class';
	if (statement.isDocument === true || statement.statementType === StatementType.document) {
		return 'sign';
	}

	const type = getActivityType(statement);
	if (type === ActivityType.join) return 'join';
	if (type === ActivityType.massConsensus) return 'massConsensus';

	return 'main';
}

/**
 * Whether a tool hint (what the pasted link's host said) may stand for a ref.
 * The hint must be a tool that can hold the ref's kind and must fit the
 * statement: `class` only for a lesson, `sign` only for a document; anything
 * else for a statement is the manager's word about where it runs. Returns the
 * hint when accepted, otherwise the tool the data itself says.
 */
export function acceptToolHint(
	hint: ProcessTool | null | undefined,
	kind: StudioProcessRefKind,
	statement: Statement | null,
): ProcessTool | undefined {
	if (!hint) return undefined;
	if (!(PROCESS_TOOL_REGISTRY[hint].refKinds as readonly string[]).includes(kind)) return undefined;
	if (kind !== 'statement' || !statement) return hint;
	if (hint === 'class') return isClassLesson(statement) ? hint : undefined;
	if (hint === 'sign') return toolOfStatement(statement) === 'sign' ? hint : undefined;
	if (toolOfStatement(statement) === 'class' || toolOfStatement(statement) === 'sign') {
		return undefined;
	}

	return hint;
}
