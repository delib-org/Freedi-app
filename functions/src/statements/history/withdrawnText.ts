/**
 * The text of a chat message that was hidden or deleted must not live on in
 * `statementHistory`. The chat keeps a hidden text itself, for 30 days
 * (`chatHidden`), and a deleted text nowhere.
 *
 * Only `text-change` entries hold text, so evaluation entries stay.
 */

import { Collections, SourceApp, Statement, StatementType } from '@freedi/shared-types';
import { db } from '../../index';
import { logError } from '../../utils/errorHandling';

/** Set by the chat app; not in shared-types yet. */
type ChatMarks = { deletedAt?: number; hiddenAt?: number };

const BATCH_SIZE = 500;

/**
 * A message that was deleted or hidden, or a paragraph of a hidden one. The chat
 * empties the text in the same write. Hiding in the other apps keeps the text,
 * so it does not count.
 */
export function isWithdrawn(statement: Statement & ChatMarks): boolean {
	if (statement.statement !== '') return false;
	if (statement.deletedAt || statement.hiddenAt) return true;

	return statement.statementType === StatementType.paragraph && statement.hide === true;
}

export async function eraseTextHistory(statementId: string): Promise<void> {
	try {
		const entries = db
			.collection(Collections.statements)
			.doc(statementId)
			.collection(Collections.statementHistory)
			.where('source', '==', 'text-change')
			.limit(BATCH_SIZE);

		while (true) {
			const snapshot = await entries.get();
			if (snapshot.empty) return;

			const batch = db.batch();
			snapshot.docs.forEach((doc) => batch.delete(doc.ref));
			await batch.commit();
			if (snapshot.size < BATCH_SIZE) return;
		}
	} catch (error) {
		logError(error, { operation: 'statementHistory.eraseTextHistory', statementId });
	}
}

/**
 * For after an entry was written: triggers may run out of order, so the message
 * may have been withdrawn, and its history erased, before that write.
 */
export async function eraseIfWithdrawnMeanwhile(statement: Statement): Promise<void> {
	if (statement.sourceApp !== SourceApp.CHAT) return;
	try {
		const snap = await db.collection(Collections.statements).doc(statement.statementId).get();
		if (snap.exists && !isWithdrawn(snap.data() as Statement)) return;
	} catch (error) {
		logError(error, {
			operation: 'statementHistory.eraseIfWithdrawnMeanwhile',
			statementId: statement.statementId,
		});

		return;
	}
	await eraseTextHistory(statement.statementId);
}

/**
 * Deleting a chat message deletes its paragraphs, and a deleted document leaves
 * its subcollections behind. Paragraphs that Freedi's own functions made may not
 * say that they are of the chat; then the message they belong to tells.
 */
export async function eraseHistoryOfDeletedParagraph(paragraph: Statement): Promise<void> {
	if (paragraph.statementType !== StatementType.paragraph) return;
	if (paragraph.sourceApp !== SourceApp.CHAT) {
		try {
			const parent = await db.collection(Collections.statements).doc(paragraph.parentId).get();
			if (!parent.exists || !isWithdrawn(parent.data() as Statement)) return;
		} catch (error) {
			logError(error, {
				operation: 'statementHistory.eraseHistoryOfDeletedParagraph',
				statementId: paragraph.statementId,
			});

			return;
		}
	}
	await eraseTextHistory(paragraph.statementId);
}
