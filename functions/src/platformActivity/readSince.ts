import type { DocumentData, Firestore } from 'firebase-admin/firestore';

/** The most documents one collection may cost in one reading. */
export const MAX_DOCS_PER_SOURCE = 20_000;

export interface Source {
	docs: DocumentData[];
	isCapped: boolean;
}

/** The newest documents of one collection since `since`, only the named fields. */
export async function readSince(
	db: Firestore,
	collectionName: string,
	timeField: string,
	since: number,
	fields: readonly string[],
): Promise<Source> {
	const snapshot = await db
		.collection(collectionName)
		.where(timeField, '>=', since)
		.orderBy(timeField, 'desc')
		.select(timeField, ...fields)
		.limit(MAX_DOCS_PER_SOURCE)
		.get();

	return {
		docs: snapshot.docs.map((doc) => doc.data()),
		isCapped: snapshot.size >= MAX_DOCS_PER_SOURCE,
	};
}
