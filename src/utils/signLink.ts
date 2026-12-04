import {
	Statement,
	StatementType,
	firstDocumentOf,
	isDocumentVisibleTo,
	isResearchModeOn,
} from '@freedi/shared-types';
import { getSignDocumentUrl, getSignDocumentsUrl } from './urlHelpers';

export interface SignLink {
	url: string;
	/** 'document' opens one document; 'documents' opens a question's list of documents. */
	kind: 'document' | 'documents';
}

type WithSignSettings = Statement & { signSettings?: unknown };

const DOCUMENT_HOLDER_TYPES: StatementType[] = [
	StatementType.option,
	StatementType.question,
	StatementType.document,
];

function isMarkedDocument(statement: Statement): boolean {
	if (statement.statementType === StatementType.document) return true;

	return statement.isDocument === true && DOCUMENT_HOLDER_TYPES.includes(statement.statementType);
}

function isFirstDocumentOfResearchFamily(child: WithSignSettings): boolean {
	return isResearchModeOn(child.signSettings) && firstDocumentOf(child) === child.statementId;
}

/**
 * Where "Open in Sign" goes for this statement, or null when Sign has nothing to show.
 * Pure: uses only what the page already has. First matching rule wins.
 */
export function signLinkFor(
	statement: Statement,
	children: readonly Statement[] = [],
	viewerId?: string,
): SignLink | null {
	if (!isDocumentVisibleTo(statement, viewerId)) return null;

	if (isMarkedDocument(statement)) {
		return { url: getSignDocumentUrl(statement.statementId), kind: 'document' };
	}

	const documents = children.filter(
		(child) => child.isDocument === true && isDocumentVisibleTo(child, viewerId),
	);

	if (documents.some(isFirstDocumentOfResearchFamily)) {
		return { url: getSignDocumentsUrl(statement.statementId), kind: 'documents' };
	}

	if (documents.length === 1) {
		return { url: getSignDocumentUrl(documents[0].statementId), kind: 'document' };
	}

	return null;
}
