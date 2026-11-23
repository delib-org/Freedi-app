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
 * Same cascade as `deleteOption` (optionDeletion.ts), one level higher, and the
 * same decision on `evaluations` docs: left in place, because the
 * `deleteEvaluation` Cloud Function would write an aggregate back onto the
 * deleted option and resurrect a ghost. Nothing reads them once the option is
 * gone. The walk is bounded by `MAX_DEPTH` instead of recursing without limit.
 */

import { Collections, Statement, StatementType, readScopesOf } from '@freedi/shared-types';
import { db, collection, getDocs, query, where } from './firebase';
import { isAdmin } from './admin';
import { findChildIds, deleteStatementIds } from './optionDeletion';

/** Levels below a sub-question: answers/paragraphs, chat/paragraphs, chat paragraphs. */
const MAX_DEPTH = 3;

export interface SubQuestionDeletionPlan {
	/** Direct answers (options) that will be deleted. */
	answers: number;
	/** Every document that will be deleted, the sub-question included. */
	total: number;
	/** Ids in delete order: deepest first, the sub-question last. */
	ids: string[];
}

/** Build the plan from the descendant levels (shallowest first) and the answer count. */
export function buildDeletionPlan(
	subQuestionId: string,
	levels: string[][],
	answers: number,
): SubQuestionDeletionPlan {
	const descendants = levels.flat();
	const ids = [...levels.slice().reverse().flat(), subQuestionId];

	return { answers, total: descendants.length + 1, ids };
}

async function countAnswers(subQuestionId: string): Promise<number> {
	const snap = await getDocs(
		query(
			collection(db, Collections.statements),
			where('parentId', '==', subQuestionId),
			where('statementType', '==', StatementType.option),
		),
	);

	return snap.size;
}

/** Read what deleting this sub-question would remove, without removing it. */
export async function planSubQuestionDeletion(
	subQuestion: Statement,
): Promise<SubQuestionDeletionPlan> {
	const scopes = readScopesOf(subQuestion);
	const levels: string[][] = [];
	let parents = [subQuestion.statementId];
	for (let depth = 0; depth < MAX_DEPTH && parents.length > 0; depth++) {
		const children = await findChildIds(parents, scopes);
		if (children.length === 0) break;
		levels.push(children);
		parents = children;
	}
	const answers = await countAnswers(subQuestion.statementId);

	return buildDeletionPlan(subQuestion.statementId, levels, answers);
}

/** Permanently delete the sub-question and its descendants. Admin only. */
export async function deleteSubQuestion(subQuestion: Statement): Promise<number> {
	if (!isAdmin()) {
		throw new Error('Not authorized to delete this question');
	}
	const plan = await planSubQuestionDeletion(subQuestion);
	await deleteStatementIds(plan.ids);

	return plan.total;
}
