/**
 * What a person can pick in the ActivityFinder: a row from their own list or
 * something a pasted id or link resolved to. A survey carries no title (clients
 * cannot read the surveys collection) and a Tables registration is resolved by
 * the server, so both are shown for what they are.
 */
import type { ProcessTool } from '@freedi/shared-types';

export type FinderChoice =
	| { kind: 'statement'; statementId: string; title: string; tool?: ProcessTool }
	| { kind: 'survey'; surveyId: string }
	| { kind: 'tableAssignment'; tableAssignmentId: string };

/** A stable key per choice: the id the callables are given. */
export function choiceKey(choice: FinderChoice): string {
	switch (choice.kind) {
		case 'survey':
			return choice.surveyId;
		case 'tableAssignment':
			return choice.tableAssignmentId;
		default:
			return choice.statementId;
	}
}

/** The tool the pasted link's host named, when the choice came from a link. */
export function choiceTool(choice: FinderChoice): ProcessTool | undefined {
	return choice.kind === 'statement' ? choice.tool : undefined;
}
