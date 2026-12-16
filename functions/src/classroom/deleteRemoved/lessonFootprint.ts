import type { DocumentReference, Firestore } from 'firebase-admin/firestore';
import {
	CLASS_LANGUAGE_FLAGS_COLLECTION,
	CLASS_SEAT_CLAIMS_COLLECTION,
	CLASS_SIDES_COLLECTION,
	CLASS_SIDE_LOCKS_COLLECTION,
	CLASS_TABLES_COLLECTION,
	Collections,
	classRegistrationOf,
	isClassHome,
	isHomeId,
	isLessonRemovable,
} from '@freedi/shared-types';
import type { Statement } from '@freedi/shared-types';
import { ClassroomError } from '../classroomErrors';
import { CLASS_CODES_COLLECTION } from '../startLesson';
import { registrationSeatsQuery } from '../registration/registrationAccess';
import { FieldValue } from 'firebase-admin/firestore';
import { deleteQuery, deleteRefs, queryInChunks } from './deleteDocs';

/**
 * Everything one lesson owns, and the order it goes in (docs/ia/join-class-remove-lessons.md 11).
 *
 * The lesson is the statement `mainId`. What belongs to it:
 *  - its descendants: questions, intro paragraphs, students' proposals, replies. Found by
 *    `parents array-contains mainId` and, for any that carry no `parents`, by walking
 *    `parentId` down from it;
 *  - the ratings and votes on those statements (`evaluations`, `votes`);
 *  - the subscriptions to the lesson and to those statements, and waiting-room entries;
 *  - the documents keyed by this lesson: tables, sides and the side lock, seat claims,
 *    registration seats, language flags, class codes;
 *  - the back reference a connected Tables registration keeps to the lesson.
 *
 * Never touched: the class home (`jcClass_*`, `jcTeacher_*`) and anything the lesson only
 * points at (the class, the school, the plan, the game, the Tables event, shared images,
 * another lesson's documents). A statement with a home id or a home setting is skipped even
 * if a query returned it.
 *
 * Order: ratings and votes first (found by the statements that still exist), then
 * subscriptions, the lesson's own documents, the descendants deepest first, and the lesson's
 * root statement LAST. A delete that stopped half-way leaves the root in place, so the same
 * call finds it and finishes. The pass repeats while new descendants appear (a student wrote
 * while the delete ran), up to MAX_PASSES.
 */

export const MAX_PASSES = 3;

function statementsCollection(firestore: Firestore) {
	return firestore.collection(Collections.statements);
}

function belongsToOthers(s: Statement): boolean {
	return isClassHome(s) || isHomeId(s.statementId);
}

/** Ids of every descendant of the lesson, deepest first. Never the root, never a home. */
export async function collectDescendants(firestore: Firestore, mainId: string): Promise<string[]> {
	const found = new Map<string, number>();
	const note = (s: Statement): void => {
		if (s.statementId === mainId || belongsToOthers(s)) return;
		found.set(s.statementId, s.parents?.length ?? 0);
	};
	const byParents = await statementsCollection(firestore)
		.where('parents', 'array-contains', mainId)
		.get();
	byParents.docs.forEach((d) => note(d.data() as Statement));

	// Walk parentId down: a statement written without `parents` is still found.
	let level: string[] = [mainId, ...found.keys()];
	const walked = new Set<string>();
	while (level.length > 0) {
		const todo = level.filter((id) => !walked.has(id));
		todo.forEach((id) => walked.add(id));
		const refs = await queryInChunks(todo, (part) =>
			statementsCollection(firestore).where('parentId', 'in', part),
		);
		const next: string[] = [];
		const docs = await Promise.all(refs.map((r) => r.get()));
		for (const snap of docs) {
			const s = snap.data() as Statement | undefined;
			if (!s || s.statementId === mainId || belongsToOthers(s) || found.has(s.statementId))
				continue;
			note(s);
			next.push(s.statementId);
		}
		level = next;
	}

	return [...found.entries()].sort((a, b) => b[1] - a[1]).map(([id]) => id);
}

async function deleteRatingsAndSubscriptions(
	firestore: Firestore,
	mainId: string,
	ids: readonly string[],
): Promise<void> {
	const all = [mainId, ...ids];
	await deleteRefs(
		firestore,
		await queryInChunks(all, (part) =>
			firestore.collection(Collections.evaluations).where('statementId', 'in', part),
		),
	);
	await deleteRefs(
		firestore,
		await queryInChunks(all, (part) =>
			firestore.collection(Collections.votes).where('parentId', 'in', part),
		),
	);
	await deleteRefs(
		firestore,
		await queryInChunks(all, (part) =>
			firestore.collection(Collections.statementsSubscribe).where('statementId', 'in', part),
		),
	);
	await deleteRefs(
		firestore,
		await queryInChunks(all, (part) =>
			firestore.collection(Collections.awaitingUsers).where('statementId', 'in', part),
		),
	);
}

/** The Tables registration a connected lesson names stops naming the lesson (the event itself stays). */
async function releaseRegistration(firestore: Firestore, main: Statement): Promise<void> {
	const registration = classRegistrationOf(main);
	if (!registration) return;
	const ref = firestore
		.collection(Collections.tableAssignments)
		.doc(registration.tableAssignmentId);
	const snap = await ref.get();
	const session = snap.data() as { contextStatementId?: string } | undefined;
	if (!session || session.contextStatementId !== main.statementId) return;
	await ref.update({ contextStatementId: FieldValue.delete(), lastUpdate: Date.now() });
}

async function deleteLessonDocuments(firestore: Firestore, main: Statement): Promise<void> {
	const mainId = main.statementId;
	const byMain = (collection: string) =>
		firestore.collection(collection).where('mainId', '==', mainId);
	await deleteQuery(firestore, byMain(CLASS_TABLES_COLLECTION));
	await deleteQuery(firestore, byMain(CLASS_SIDES_COLLECTION));
	await deleteQuery(firestore, byMain(CLASS_SEAT_CLAIMS_COLLECTION));
	await deleteQuery(firestore, byMain(CLASS_LANGUAGE_FLAGS_COLLECTION));
	await deleteQuery(firestore, byMain(CLASS_CODES_COLLECTION));
	await deleteQuery(firestore, registrationSeatsQuery(firestore, mainId));
	const refs: DocumentReference[] = [firestore.collection(CLASS_SIDE_LOCKS_COLLECTION).doc(mainId)];
	const code = main.statementSettings?.classCode;
	if (typeof code === 'string' && code) {
		// Only a code that really points here: another lesson's code is never ours.
		const codeRef = firestore.collection(CLASS_CODES_COLLECTION).doc(code);
		const codeSnap = await codeRef.get();
		if ((codeSnap.data() as { mainId?: string } | undefined)?.mainId === mainId) refs.push(codeRef);
	}
	await deleteRefs(firestore, refs);
	await releaseRegistration(firestore, main);
}

/** Refuses a lesson that came back to life, or lost its removed flag, since the delete began. */
function assertStillDeletable(main: Statement): void {
	if (typeof main.statementSettings?.lessonRemovedAt !== 'number') {
		throw new ClassroomError('failed-precondition', 'The lesson is not removed', 'not-removed');
	}
	if (!isLessonRemovable(main.statementSettings?.lessonPlan)) {
		throw new ClassroomError(
			'failed-precondition',
			'A lesson that is running cannot be deleted',
			'lesson-running',
		);
	}
}

/**
 * Deletes the lesson and everything it owns; the root statement last. `main` is the
 * lesson as the caller read it. Safe to run again after a failure at any point.
 */
export async function deleteLesson(firestore: Firestore, main: Statement): Promise<void> {
	const mainId = main.statementId;
	if (belongsToOthers(main)) {
		throw new ClassroomError('failed-precondition', 'This is not a lesson');
	}
	await deleteLessonDocuments(firestore, main);
	const root = statementsCollection(firestore).doc(mainId);
	for (let pass = 0; pass < MAX_PASSES; pass++) {
		// A reopen or a start while the delete runs stops it before it goes any further.
		const reread = await root.get();
		if (!reread.exists) return;
		assertStillDeletable(reread.data() as Statement);
		const ids = await collectDescendants(firestore, mainId);
		if (ids.length === 0 && pass > 0) break;
		await deleteRatingsAndSubscriptions(firestore, mainId, ids);
		await deleteRefs(
			firestore,
			ids.map((id) => statementsCollection(firestore).doc(id)),
		);
	}
	await root.delete();
}
