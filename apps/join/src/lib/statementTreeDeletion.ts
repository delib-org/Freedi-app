/**
 * Client of `fn_joinDeleteStatementTree`: deletes a sub-question or an answer
 * with everything under it on the server. The browser cannot do it itself —
 * firestore.rules judges every delete in a batch separately and denies any
 * real tree — so the server decides who may delete and does the cascade.
 */

import type {
	JoinDeleteStatementTreeRequest,
	JoinDeleteStatementTreeResponse,
} from '@freedi/shared-types';
import { functions, httpsCallable } from './firebase';

export const DELETE_STATEMENT_TREE_CALLABLE = 'fn_joinDeleteStatementTree';

const PERMISSION_DENIED = 'functions/permission-denied';

/** Delete `statementId` and its descendants. Resolves to the number of documents removed. */
export async function deleteStatementTree(statementId: string): Promise<number> {
	const call = httpsCallable<JoinDeleteStatementTreeRequest, JoinDeleteStatementTreeResponse>(
		functions,
		DELETE_STATEMENT_TREE_CALLABLE,
	);
	const result = await call({ statementId });

	return result.data.deleted;
}

/** True when the server refused because the caller may not delete this statement. */
export function isPermissionDenied(error: unknown): boolean {
	return (
		typeof error === 'object' &&
		error !== null &&
		(error as { code?: unknown }).code === PERMISSION_DENIED
	);
}
