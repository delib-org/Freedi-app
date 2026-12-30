import type { DocumentReference, Firestore } from 'firebase-admin/firestore';
import { FieldValue } from 'firebase-admin/firestore';
import { CLASS_RAW_NEEDS_COLLECTION, needsStudentDocId } from '@freedi/shared-types';
import type { ClassRawNeed } from '@freedi/shared-types';
import { withoutRetired } from '../../studentName';

/** The sentences the students wrote. A doc's id holds its writer's uid: it goes to no model and no log. */

export interface StoredRawNeed {
	id: string;
	need: ClassRawNeed;
}

export const rawNeedRefById = (firestore: Firestore, id: string): DocumentReference =>
	firestore.collection(CLASS_RAW_NEEDS_COLLECTION).doc(id);

export const rawNeedRef = (firestore: Firestore, mainId: string, uid: string): DocumentReference =>
	rawNeedRefById(firestore, needsStudentDocId(mainId, uid));

export const rawNeedsQuery = (firestore: Firestore, mainId: string) =>
	firestore.collection(CLASS_RAW_NEEDS_COLLECTION).where('mainId', '==', mainId);

/** In the order they were sent. */
export async function readRawNeeds(firestore: Firestore, mainId: string): Promise<StoredRawNeed[]> {
	const { docs } = await rawNeedsQuery(firestore, mainId).get();

	const written = docs.map((doc) => {
		const need = doc.data() as ClassRawNeed;

		return { id: doc.id, uid: need.uid, need };
	});

	return (await withoutRetired(firestore, mainId, written))
		.map(({ id, need }) => ({ id, need }))
		.sort((a, b) => a.need.sentAt - b.need.sentAt);
}

/**
 * Tells each sentence which need it joined. Done before the needs reach the game doc: until
 * they do, the version it names is nobody's, and the next mix writes every sentence again.
 */
export async function markJoined(
	firestore: Firestore,
	joined: ReadonlyMap<string, string | null>,
	needsVersion: number,
): Promise<void> {
	if (joined.size === 0) return;
	const batch = firestore.batch();
	for (const [id, needId] of joined) {
		batch.update(rawNeedRefById(firestore, id), {
			needsVersion,
			classNeedId: needId ?? FieldValue.delete(),
		});
	}
	await batch.commit();
}
