import { StatementType } from '../TypeEnums';
import type { Statement } from './StatementTypes';

/** The parentId of a statement that has nothing above it. */
const TOP_PARENT = 'top';

const CONTAINER_TYPES: readonly StatementType[] = [
	StatementType.group,
	StatementType.question,
	StatementType.document,
];

/** The fields that decide whether a statement is a container. */
export type ContainerFields = Pick<Statement, 'statementType' | 'parentId'> &
	Partial<Pick<Statement, 'isDocument'>>;

/**
 * A container holds its own hosts: a space, a question, a document, or anything
 * at the top. Everything else (an answer, a message, a paragraph) is an item,
 * and its hosts are those of the containers above it.
 *
 * `firestore.rules` (hostsAboveParentItem) keeps the same list.
 */
export function isContainer(statement: ContainerFields): boolean {
	return (
		CONTAINER_TYPES.includes(statement.statementType) ||
		statement.isDocument === true ||
		statement.parentId === TOP_PARENT
	);
}
