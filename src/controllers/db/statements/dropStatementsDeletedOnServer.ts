import { getDoc } from 'firebase/firestore';
import { deleteStatement } from '@/redux/statements/statementsSlice';
import { store } from '@/redux/store';
import { createStatementRef } from '@/utils/firebaseUtils';
import { logError } from '@/utils/errorHandling';

/**
 * A limited listener cannot tell a real delete from a statement pushed out of
 * its window when both come in the same snapshot as an addition. A merge does
 * exactly that: it deletes the originals and adds the merged answer. Ask the
 * server about each one and drop from the store only the statements that are
 * really gone, so no card stays on screen for a statement that no longer
 * exists (Sentry FREEDI-APP-3S, FREEDI-APP-3V).
 */
export async function dropStatementsDeletedOnServer(statementIds: string[]): Promise<void> {
	await Promise.all(
		statementIds.map(async (statementId) => {
			try {
				const snapshot = await getDoc(createStatementRef(statementId));
				if (!snapshot.exists()) store.dispatch(deleteStatement(statementId));
			} catch (error) {
				logError(error, {
					operation: 'statements.dropStatementsDeletedOnServer',
					statementId,
				});
			}
		}),
	);
}
