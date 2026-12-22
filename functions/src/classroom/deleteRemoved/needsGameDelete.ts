import type { Firestore } from 'firebase-admin/firestore';
import { NEEDS_GAME_COLLECTIONS } from '@freedi/shared-types';
import { needsGameRef } from '../needs/engine/gameRef';
import { deleteQuery, deleteSubcollections } from './deleteDocs';

/** Deletes every document of a lesson's needs game. Nothing to do for today's game. */
export async function deleteNeedsGame(firestore: Firestore, mainId: string): Promise<void> {
	await deleteSubcollections(firestore, needsGameRef(firestore, mainId));
	for (const collection of NEEDS_GAME_COLLECTIONS) {
		await deleteQuery(firestore, firestore.collection(collection).where('mainId', '==', mainId));
	}
}
