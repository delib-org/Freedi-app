import { isClassHome, isClassLesson } from '../classroom/classPlanModel';
import type { ProcessTool } from '../studio/StudioProcess';
import { toolOfStatement } from '../event/processToolRegistry';
import { SourceApp } from '../engagement/SourceApp';
import type { Statement } from '../statement/StatementTypes';
import { StatementType } from '../TypeEnums';
import { PlatformApp } from './PlatformActivity';

/** The fields of a statement that say which app it belongs to. */
export type ActivityStatement = Pick<Statement, 'statementId' | 'parentId'> &
	Partial<Statement> & {
		/** Written by Flow on the top of a deliberation; Flow stamps nothing else. */
		deliberationConfig?: object;
	};

const TOP = 'top';
/** Main labels all it writes since 18 March 2026; two weeks for that release to reach everyone. */
const MAIN_LABELS_SINCE = Date.UTC(2026, 3, 1);

const APP_OF_SOURCE: Partial<Record<SourceApp, PlatformApp>> = {
	[SourceApp.SIGN]: PlatformApp.sign,
	[SourceApp.MASS_CONSENSUS]: PlatformApp.massConsensus,
	[SourceApp.AGORA]: PlatformApp.agora,
	[SourceApp.JOIN]: PlatformApp.join,
	[SourceApp.ODYSSEY]: PlatformApp.odyssey,
};

const APP_OF_TOOL: Partial<Record<ProcessTool, PlatformApp>> = {
	class: PlatformApp.class,
	sign: PlatformApp.sign,
	join: PlatformApp.join,
	massConsensus: PlatformApp.massConsensus,
};

/** The app a container was built for, or null when it is a plain discussion. */
function appOfContainer(container: ActivityStatement): PlatformApp | null {
	if (container.agoraSessionId) return PlatformApp.agora;
	if (container.deliberationConfig) return PlatformApp.flow;

	return (
		APP_OF_TOOL[toolOfStatement(container as Statement)] ??
		(container.sourceApp ? APP_OF_SOURCE[container.sourceApp] : undefined) ??
		null
	);
}

/** Join leaves no label on a question it makes, and since Main labels its own, that tells them apart. */
function isMadeInJoin(question: ActivityStatement): boolean {
	return !question.sourceApp && (question.createdAt ?? 0) >= MAIN_LABELS_SINCE;
}

/**
 * The app something happened in, from the statements above it (nearest first).
 * A class wins over everything inside it: its lessons are built from ordinary
 * questions, and Class stamps no `sourceApp` of its own.
 */
export function appOfContext(ancestors: readonly ActivityStatement[]): PlatformApp {
	if (ancestors.some((ancestor) => isClassHome(ancestor) || isClassLesson(ancestor))) {
		return PlatformApp.class;
	}
	for (const ancestor of ancestors) {
		const app = appOfContainer(ancestor);
		if (app) return app;
	}

	const question = ancestors.find(({ statementType }) => statementType === StatementType.question);

	return question && isMadeInJoin(question) ? PlatformApp.join : PlatformApp.main;
}

/**
 * The app a statement was written in. Its own stamp is the best witness: a
 * question made for Mass Consensus can also be answered from the main app.
 */
export function appOfStatement(
	statement: ActivityStatement,
	ancestors: readonly ActivityStatement[],
): PlatformApp {
	const context = appOfContext([statement, ...ancestors]);
	if (context === PlatformApp.class) return context;
	if (statement.agoraSessionId) return PlatformApp.agora;
	// Studio is the only writer of `organizationId`, on what a consultant creates there.
	if (statement.organizationId) return PlatformApp.studio;
	if (statement.sourceApp === SourceApp.MAIN) return PlatformApp.main;

	return (statement.sourceApp && APP_OF_SOURCE[statement.sourceApp]) || context;
}

/** Ids of the statements above this one, nearest first. */
export function ancestorIdsOf(statement: ActivityStatement): string[] {
	const upwards = [...(statement.parents ?? [])].reverse();

	return [...new Set([statement.parentId, ...upwards, statement.topParentId ?? TOP])].filter(
		(id) => id && id !== TOP && id !== statement.statementId,
	);
}
