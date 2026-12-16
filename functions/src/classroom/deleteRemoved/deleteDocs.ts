import type { DocumentReference, Firestore, Query } from 'firebase-admin/firestore';
import { BATCH_WRITE_LIMIT, chunk, commitInBatches } from '../batchedWrites';

/**
 * Deleting many documents for `classDeleteRemoved`: reads in chunks of the `in`
 * query limit, deletes in batches at the Firestore limit. Every helper is safe to
 * run again: deleting a document that is already gone is not an error.
 */

/** Most values one `in` filter takes. */
export const IN_QUERY_LIMIT = 30;

/** Deletes the documents, one batch per BATCH_WRITE_LIMIT. */
export async function deleteRefs(
	firestore: Firestore,
	refs: readonly DocumentReference[],
): Promise<void> {
	await commitInBatches(
		firestore,
		refs.map((ref) => ({ kind: 'delete' as const, ref })),
		BATCH_WRITE_LIMIT,
	);
}

/** Runs `build` once per chunk of `values` (an `in` filter holds IN_QUERY_LIMIT) and returns every document found. */
export async function queryInChunks(
	values: readonly string[],
	build: (part: string[]) => Query,
): Promise<DocumentReference[]> {
	const found: DocumentReference[] = [];
	for (const part of chunk([...values], IN_QUERY_LIMIT)) {
		const snap = await build(part).get();
		snap.docs.forEach((d) => found.push(d.ref));
	}

	return found;
}

/** Deletes every document of one query result. */
export async function deleteQuery(firestore: Firestore, query: Query): Promise<void> {
	const snap = await query.get();
	await deleteRefs(
		firestore,
		snap.docs.map((d) => d.ref),
	);
}

/**
 * Deletes a document's subcollections and, under them, anything deeper, one page
 * at a time. The document itself is NOT deleted: the caller does that last, so a
 * half-finished delete still finds its document.
 */
export async function deleteSubcollections(
	firestore: Firestore,
	ref: DocumentReference,
): Promise<void> {
	const collections = await ref.listCollections();
	for (const collection of collections) {
		for (;;) {
			const page = await collection.limit(BATCH_WRITE_LIMIT).get();
			if (page.empty) break;
			for (const child of page.docs) await deleteSubcollections(firestore, child.ref);
			await deleteRefs(
				firestore,
				page.docs.map((d) => d.ref),
			);
		}
	}
}
