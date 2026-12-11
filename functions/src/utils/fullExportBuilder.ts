import type { Firestore, QueryDocumentSnapshot } from 'firebase-admin/firestore';
import {
	Collections,
	Statement,
	StatementType,
	FullExportResponse,
	toExportRows,
} from '@freedi/shared-types';

const PAGE_SIZE = 500;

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

/** Every child of the statement, hidden ones included, paged by document id. */
async function readAllChildren(firestore: Firestore, statementId: string): Promise<Statement[]> {
	const children: Statement[] = [];
	let last: QueryDocumentSnapshot | undefined;

	for (;;) {
		let query = firestore
			.collection(Collections.statements)
			.where('parentId', '==', statementId)
			.orderBy('__name__')
			.limit(PAGE_SIZE);

		if (last) query = query.startAfter(last);

		const snapshot = await query.get();

		snapshot.docs.forEach((doc) => children.push(doc.data() as Statement));
		if (snapshot.docs.length < PAGE_SIZE) break;
		last = snapshot.docs[snapshot.docs.length - 1];
	}

	return children;
}

/**
 * The one export builder: every child of the question read with the Admin SDK,
 * document-body rows and empty themes left out, shaped as export rows plus the
 * counts. `fullExport` (Main app) and `fn_studioActivityExport` (Studio) both
 * call it, so the two files cannot drift. The caller has already authorized.
 */
export async function buildFullExport(
	firestore: Firestore,
	main: Statement,
): Promise<FullExportResponse> {
	const all = await readAllChildren(firestore, main.statementId);
	const candidates = all.filter((child) => !isDocumentBodyRow(child));
	const children = candidates.filter((child) => !isEmptyTheme(child));
	const rows = toExportRows(main, children);

	return {
		...rows,
		meta: {
			total: children.length,
			hiddenCount: children.filter((child) => child.hide === true).length,
			skippedEmptyThemes: candidates.length - children.length,
			exportedAt: Date.now(),
		},
	};
}
