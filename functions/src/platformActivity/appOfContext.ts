import {
	isClassHome,
	isClassLesson,
	PlatformApp,
	SourceApp,
	Statement,
	toolOfStatement,
} from '@freedi/shared-types';
import type { ProcessTool } from '@freedi/shared-types';

/** The fields of a statement that say which app it belongs to. */
export type ActivityStatement = Pick<Statement, 'statementId' | 'parentId'> & Partial<Statement>;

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

	return (
		APP_OF_TOOL[toolOfStatement(container as Statement)] ??
		(container.sourceApp ? APP_OF_SOURCE[container.sourceApp] : undefined) ??
		null
	);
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

	return PlatformApp.main;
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
