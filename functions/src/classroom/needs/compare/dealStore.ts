import type { DocumentReference, Firestore } from 'firebase-admin/firestore';
import {
	CLASS_COMPARISONS_COLLECTION,
	CLASS_NEEDS_FINALS_DOC,
	CLASS_NEEDS_SERVER_SUBCOLLECTION,
	needsStudentDocId,
} from '@freedi/shared-types';
import type { ClassComparison, ClassNeedsFinals } from '@freedi/shared-types';
import { withoutRetired } from '../../studentName';
import { needsGameRef } from '../engine/gameRef';

/** The dealt sets of the students, and the server's list of which group is behind each key. */

export const comparisonRef = (
	firestore: Firestore,
	mainId: string,
	uid: string,
): DocumentReference =>
	firestore.collection(CLASS_COMPARISONS_COLLECTION).doc(needsStudentDocId(mainId, uid));

export async function readComparisons(
	firestore: Firestore,
	mainId: string,
): Promise<ClassComparison[]> {
	const { docs } = await firestore
		.collection(CLASS_COMPARISONS_COLLECTION)
		.where('mainId', '==', mainId)
		.get();

	const sets = docs.map((doc) => doc.data() as ClassComparison);

	return withoutRetired(firestore, mainId, sets);
}

export const finalsRef = (firestore: Firestore, mainId: string): DocumentReference =>
	needsGameRef(firestore, mainId)
		.collection(CLASS_NEEDS_SERVER_SUBCOLLECTION)
		.doc(CLASS_NEEDS_FINALS_DOC);

export async function readFinals(
	firestore: Firestore,
	mainId: string,
): Promise<ClassNeedsFinals | null> {
	return (
		((await finalsRef(firestore, mainId).get()).data() as ClassNeedsFinals | undefined) ?? null
	);
}
