import type { Firestore } from 'firebase-admin/firestore';
import { Statement, StatementType, FullExportResponse, toExportRows } from '@freedi/shared-types';
import { readQuestionTree, statementsBelowRoot } from './questionTree';

/** Document-body rows are not ideas: the client selector drops them too. */
function isDocumentBodyRow(statement: Statement): boolean {
	return (
		statement.statementType === StatementType.paragraph ||
		statement.statementType === StatementType.document ||
		statement.doc?.isOfficialParagraph === true
	);
}

/** A topic-cluster theme that holds no ideas is an empty shell, not data. */
function isEmptyTheme(statement: Statement): boolean {
	return (
		statement.isCluster === true &&
		statement.derivedByPipeline === 'topic-cluster' &&
		(statement.integratedOptions ?? []).length === 0
	);
}

/**
 * The one export builder: every statement under the question and under each of
 * its sub-questions, at any depth, read with the Admin SDK, document-body rows and empty themes left out, shaped as export rows plus the
 * counts. `fullExport` (Main app) and `fn_studioActivityExport` (Studio) both
 * call it, so the two files cannot drift. The caller has already authorized.
 */
export async function buildFullExport(
	firestore: Firestore,
	main: Statement,
): Promise<FullExportResponse> {
	const tree = await readQuestionTree(firestore, main);
	const candidates = statementsBelowRoot(tree).filter((child) => !isDocumentBodyRow(child));
	const children = candidates.filter((child) => !isEmptyTheme(child));
	const rows = toExportRows(main, children);

	return {
		...rows,
		meta: {
			total: children.length,
			hiddenCount: children.filter((child) => child.hide === true).length,
			skippedEmptyThemes: candidates.length - children.length,
			questionCount: tree.length,
			exportedAt: Date.now(),
		},
	};
}
