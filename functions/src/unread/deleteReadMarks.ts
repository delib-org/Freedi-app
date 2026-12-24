import type { Firestore } from 'firebase-admin/firestore';
import { Collections } from '@freedi/shared-types';

/** Firestore's limit on writes in one batch. */
const DELETE_BATCH_SIZE = 500;

/** Deletes everyone's read marks for one deleted space. Returns how many. */
export async function deleteReadMarksOfSpace(db: Firestore, spaceId: string): Promise<number> {
	let deleted = 0;
	for (;;) {
		const page = await db
			.collection(Collections.readMarks)
			.where('topParentId', '==', spaceId)
			.limit(DELETE_BATCH_SIZE)
			.get();
		if (page.empty) return deleted;

		const batch = db.batch();
		page.docs.forEach((doc) => batch.delete(doc.ref));
		await batch.commit();
		deleted += page.size;
		if (page.size < DELETE_BATCH_SIZE) return deleted;
	}
}
