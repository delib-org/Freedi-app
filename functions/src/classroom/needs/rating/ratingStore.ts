import type { DocumentReference, Firestore } from 'firebase-admin/firestore';
import {
	CLASS_NEEDS_RATING_COUNTS_DOC,
	CLASS_NEEDS_RATING_POOL_DOC,
	CLASS_NEEDS_SERVER_SUBCOLLECTION,
	CLASS_PROPOSAL_RATINGS_COLLECTION,
	Collections,
	needsStudentDocId,
	studentCountOf,
} from '@freedi/shared-types';
import type {
	ClassProposalRatings,
	ClassRatingCounts,
	ClassRatingPool,
	ClassTable,
	RatingPoolEntry,
	Statement,
	StudentRatings,
} from '@freedi/shared-types';
import { withoutRetired } from '../../studentName';
import { needsGameRef } from '../engine/gameRef';

/**
 * Where the rating is kept: one doc per student (theirs alone to read), and two docs no client
 * reads: which group and text is behind each key, and how often each key was rated.
 */

export const ratingsRef = (firestore: Firestore, mainId: string, uid: string): DocumentReference =>
	firestore.collection(CLASS_PROPOSAL_RATINGS_COLLECTION).doc(needsStudentDocId(mainId, uid));

export async function readRatings(
	firestore: Firestore,
	mainId: string,
): Promise<ClassProposalRatings[]> {
	const { docs } = await firestore
		.collection(CLASS_PROPOSAL_RATINGS_COLLECTION)
		.where('mainId', '==', mainId)
		.get();

	const ratings = docs.map((doc) => doc.data() as ClassProposalRatings);

	return withoutRetired(firestore, mainId, ratings);
}

/** What a student who was handed nothing yet holds. */
export const noRatings = (mainId: string, uid: string, now: number): ClassProposalRatings => ({
	mainId,
	uid,
	cards: [],
	ratings: {},
	missing: {},
	left: 0,
	updatedAt: now,
});

const serverDoc = (firestore: Firestore, mainId: string, id: string): DocumentReference =>
	needsGameRef(firestore, mainId).collection(CLASS_NEEDS_SERVER_SUBCOLLECTION).doc(id);

export const poolRef = (firestore: Firestore, mainId: string): DocumentReference =>
	serverDoc(firestore, mainId, CLASS_NEEDS_RATING_POOL_DOC);

export const countsRef = (firestore: Firestore, mainId: string): DocumentReference =>
	serverDoc(firestore, mainId, CLASS_NEEDS_RATING_COUNTS_DOC);

export const NO_POOL: ClassRatingPool = { proposals: [], syncedAt: 0 };

export async function readPool(firestore: Firestore, mainId: string): Promise<ClassRatingPool> {
	return (
		((await poolRef(firestore, mainId).get()).data() as ClassRatingPool | undefined) ?? NO_POOL
	);
}

export async function readCounts(firestore: Firestore, mainId: string): Promise<ClassRatingCounts> {
	const counts = (await countsRef(firestore, mainId).get()).data() as
		| Partial<ClassRatingCounts>
		| undefined;

	return { load: counts?.load ?? {}, rated: counts?.rated ?? {} };
}

/** The texts in play: what is handed out, and what the results count. */
export const activeOf = ({ proposals }: ClassRatingPool): RatingPoolEntry[] =>
	proposals.filter(({ active }) => active);

/** uid -> the group they sit in now. */
export function seatsOf(tables: readonly ClassTable[]): Map<string, string> {
	return new Map(
		tables.flatMap(({ tableId, memberUids }) => memberUids.map((uid) => [uid, tableId])),
	);
}

/** The rating docs as the pure functions read them: with each student's group of this moment. */
export function studentRatings(
	docs: readonly ClassProposalRatings[],
	seats: ReadonlyMap<string, string>,
): StudentRatings[] {
	return docs.map(({ uid, ratings = {}, missing = {} }) => ({
		uid,
		tableId: seats.get(uid) ?? null,
		ratings,
		missing,
	}));
}

/** key -> how many students gave it a face. */
export function ratedCounts(docs: readonly ClassProposalRatings[]): Record<string, number> {
	const counts: Record<string, number> = {};
	for (const { ratings = {} } of docs) {
		for (const key of Object.keys(ratings)) counts[key] = (counts[key] ?? 0) + 1;
	}

	return counts;
}

/** Students in the game: the lesson's own count, and never fewer than are seated. */
export async function studentsIn(
	firestore: Firestore,
	mainId: string,
	seated: number,
): Promise<number> {
	const lesson = (await firestore.collection(Collections.statements).doc(mainId).get()).data() as
		| Statement
		| undefined;

	return Math.max(seated, lesson ? (studentCountOf(lesson) ?? 0) : 0);
}
