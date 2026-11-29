/**
 * Admin-only deletion of a hub sub-question and everything under it.
 *
 *   sub-question
 *     ├── paragraph children
 *     └── answers (options)
 *           ├── paragraph children
 *           └── chat messages
 *                 └── paragraph children
 *
 * The cascade runs on the server (`fn_joinDeleteStatementTree`, see
 * statementTreeDeletion.ts): it checks the caller is an admin of the
 * sub-question or of any question above it, and leaves `evaluations` in place
 * as `deleteOption` always has. The browser only counts the answers for the
 * confirm dialog.
 */

import { Collections, Statement, StatementType } from '@freedi/shared-types';
import { db, collection, getDocs, query, where } from './firebase';
import { isAdmin } from './admin';
import { deleteStatementTree } from './statementTreeDeletion';

export interface SubQuestionDeletionPlan {
	/** Direct answers (options) that will be deleted. */
	answers: number;
}

/** Read how many answers deleting this sub-question would remove, without removing it. */
export async function planSubQuestionDeletion(
	subQuestion: Statement,
): Promise<SubQuestionDeletionPlan> {
	const snap = await getDocs(
		query(
			collection(db, Collections.statements),
			where('parentId', '==', subQuestion.statementId),
			where('statementType', '==', StatementType.option),
		),
	);

	return { answers: snap.size };
}

/**
 * Permanently delete the sub-question and its descendants. Admin only; the
 * server enforces it, this guard only spares a call that would be refused.
 * Resolves to the number of documents removed.
 */
export async function deleteSubQuestion(subQuestion: Statement): Promise<number> {
	if (!isAdmin()) {
		throw new Error('Not authorized to delete this question');
	}

	return deleteStatementTree(subQuestion.statementId);
}
