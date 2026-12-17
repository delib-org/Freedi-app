import type { Change, DocumentSnapshot, FirestoreEvent } from 'firebase-functions/v2/firestore';
import { Statement } from '@freedi/shared-types';
import { setupHostsOfNewContainer } from './setupAdminsForStatement';
import { becameContainer } from './utils/nearestContainer';

/** An answer that becomes a question or a document starts to hold its own hosts. */
export async function onStatementBecameContainer(
	event: FirestoreEvent<Change<DocumentSnapshot> | undefined, { statementId: string }>,
): Promise<void> {
	const before = event.data?.before.data() as Statement | undefined;
	const after = event.data?.after.data() as Statement | undefined;
	if (!after || !becameContainer(before, after)) return;

	await setupHostsOfNewContainer({ ...after, statementId: event.params.statementId });
}
