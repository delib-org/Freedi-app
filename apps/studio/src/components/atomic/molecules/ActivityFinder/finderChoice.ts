/**
 * What a person can pick in the ActivityFinder: a row from their own list or
 * something a pasted id or link resolved to. A survey carries no title (clients
 * cannot read the surveys collection) and a Tables registration is resolved by
 * the server, so both are shown for what they are.
 */
export type FinderChoice =
	| { kind: 'statement'; statementId: string; title: string }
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
