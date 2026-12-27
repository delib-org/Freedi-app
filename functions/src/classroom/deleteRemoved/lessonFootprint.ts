import type {
	DocumentReference,
	Firestore,
	Query,
	QueryDocumentSnapshot,
} from 'firebase-admin/firestore';
import {
	CLASS_LANGUAGE_FLAGS_COLLECTION,
	CLASS_NAME_CLAIMS_COLLECTION,
	CLASS_SEAT_CLAIMS_COLLECTION,
	CLASS_SIDES_COLLECTION,
	CLASS_SIDE_LOCKS_COLLECTION,
	CLASS_TABLES_COLLECTION,
	Collections,
	classRegistrationOf,
	isClassHome,
	isHomeId,
} from '@freedi/shared-types';
import type { Statement } from '@freedi/shared-types';
import { ClassroomError } from '../classroomErrors';
import { BATCH_WRITE_LIMIT, chunk } from '../batchedWrites';
import { assertDeletableLesson, assertForceDeletableLesson } from './lessonGate';
import { CLASS_CODES_COLLECTION } from '../startLesson';
import { registrationSeatsQuery } from '../registration/registrationAccess';
import { FieldValue } from 'firebase-admin/firestore';
import { deleteNeedsGame } from './needsGameDelete';
import { IN_QUERY_LIMIT, deleteQuery, deleteRefs, queryInChunks } from './deleteDocs';

/**
 * Everything one lesson owns, and the order it goes in (docs/ia/join-class-remove-lessons.md 11).
 *
 * The lesson is the statement `mainId`. What belongs to it:
 *  - its descendants: questions, intro paragraphs, students' proposals, replies. Found by
 *    `parents array-contains mainId` and, for any that carry no `parents`, by walking
 *    `parentId` down from it;
 *  - the ratings and votes on those statements (`evaluations`, `votes`), found by statement AND by
 *    parent, so the ratings of an answer that is already gone (and the replies under it) go too;
 *  - who took part (`evaluationParticipants`), the answer notice state and the statement history;
 *  - the subscriptions to the lesson and to those statements, and waiting-room entries;
 *  - the documents keyed by this lesson: tables, sides and the side lock, seat claims,
 *    registration seats, language flags, class codes, and the documents of a needs game;
 *  - the back reference a connected Tables registration keeps to the lesson.
 *
 * Never touched: the class home (`jcClass_*`, `jcTeacher_*`) and anything the lesson only
 * points at (the class, the school, the plan, the game, the Tables event, shared images,
 * another lesson's documents). A statement with a home id or a home setting is skipped even
 * if a query returned it.
 *
 * Order: the lesson is marked as being deleted (lessonGate), then the lesson's own documents,
 * then, per pass, ratings, votes, participants, subscriptions, and the descendants deepest first
 * (by walked depth); the lesson's root statement goes LAST. A delete that stopped half-way leaves
 * the root in place, so the same call finds it and finishes. After the root is gone the sweep
 * runs again, so what a student wrote while the delete ran goes too, up to MAX_PASSES.
 */

export const MAX_PASSES = 3;
/** Statements whose history is deleted at the same time. */
const HISTORY_PARALLEL = 20;

type Depths = Map<string, number>;

function statementsCollection(firestore: Firestore) {
	return firestore.collection(Collections.statements);
}

function belongsToOthers(s: Statement): boolean {
	return isClassHome(s) || isHomeId(s.statementId);
}

/** Adds the children of `frontier` (and theirs) to `found`, one level deeper each time. */
async function walkDown(
	firestore: Firestore,
	frontier: readonly string[],
	startDepth: number,
	mainId: string,
	found: Depths,
): Promise<void> {
	let level = [...frontier];
	let depth = startDepth;
	while (level.length > 0) {
		const refs = await queryInChunks(level, (part) =>
			statementsCollection(firestore).where('parentId', 'in', part),
		);
		const snaps = await Promise.all(refs.map((r) => r.get()));
		const next: string[] = [];
		for (const snap of snaps) {
			const s = snap.data() as Statement | undefined;
			if (!s || s.statementId === mainId || belongsToOthers(s) || found.has(s.statementId))
				continue;
			found.set(s.statementId, depth);
			next.push(s.statementId);
		}
		level = next;
		depth += 1;
	}
}

/**
 * Every descendant of the lesson with its walked depth (children of the root are 1). Never the
 * root, never a home. Found by walking `parentId` down, and by `parents array-contains` for any
 * whose chain is cut; those count from their `parents` length.
 */
export async function collectDescendants(firestore: Firestore, mainId: string): Promise<Depths> {
	const found: Depths = new Map();
	await walkDown(firestore, [mainId], 1, mainId, found);
	const byParents = await statementsCollection(firestore)
		.where('parents', 'array-contains', mainId)
		.get();
	const added: string[] = [];
	for (const d of byParents.docs) {
		const s = d.data() as Statement;
		if (s.statementId === mainId || belongsToOthers(s) || found.has(s.statementId)) continue;
		found.set(s.statementId, Math.max(1, s.parents?.length ?? 1));
		added.push(s.statementId);
	}
	if (added.length > 0) await walkDown(firestore, added, 2, mainId, found);

	return found;
}

async function refsOf(
	ids: readonly string[],
	build: (part: string[]) => Query,
): Promise<DocumentReference[]> {
	return queryInChunks(ids, build);
}

/** Every rating that names a statement of the lesson, or hangs under one (also under a missing one). */
async function ratingsOf(
	firestore: Firestore,
	all: readonly string[],
): Promise<QueryDocumentSnapshot[]> {
	const col = firestore.collection(Collections.evaluations);
	const out = new Map<string, QueryDocumentSnapshot>();
	for (const field of ['statementId', 'parentId']) {
		for (const part of chunk([...all], IN_QUERY_LIMIT)) {
			(await col.where(field, 'in', part).get()).docs.forEach((d) => out.set(d.ref.path, d));
		}
	}

	return [...out.values()];
}

/** Ids a rating names that have no statement any more: answers already deleted, whose replies stay. */
async function missingRated(
	firestore: Firestore,
	ratings: readonly QueryDocumentSnapshot[],
	known: ReadonlySet<string>,
): Promise<string[]> {
	const named = new Set<string>();
	for (const r of ratings) {
		const id = (r.data() as { statementId?: unknown }).statementId;
		if (typeof id === 'string' && id && !known.has(id)) named.add(id);
	}
	const ids = [...named];
	if (ids.length === 0) return [];
	const snaps = await firestore.getAll(...ids.map((id) => statementsCollection(firestore).doc(id)));

	return ids.filter((_, i) => !snaps[i].exists);
}

async function deleteHistory(firestore: Firestore, ids: readonly string[]): Promise<void> {
	for (const part of chunk([...ids], HISTORY_PARALLEL)) {
		await Promise.all(
			part.map(async (id) => {
				const col = statementsCollection(firestore)
					.doc(id)
					.collection(Collections.statementHistory);
				for (;;) {
					const page = await col.limit(BATCH_WRITE_LIMIT).get();
					if (page.empty) break;
					await deleteRefs(
						firestore,
						page.docs.map((d) => d.ref),
					);
				}
			}),
		);
	}
}

async function deleteNoticeState(firestore: Firestore, ids: readonly string[]): Promise<void> {
	for (const part of chunk([...ids], IN_QUERY_LIMIT)) {
		const refs = part.map((id) => firestore.collection(Collections.answerNoticeState).doc(id));
		const snaps = await firestore.getAll(...refs);
		await deleteRefs(
			firestore,
			snaps.filter((s) => s.exists).map((s) => s.ref),
		);
	}
}

/**
 * One pass over what hangs under the lesson: ratings, votes, participants, notice state, history,
 * subscriptions, then the statements deepest first. Returns how many documents it found, so the
 * caller knows when a pass finds nothing more.
 */
async function purgePass(
	firestore: Firestore,
	mainId: string,
	keepSubscriptionId: string | null,
): Promise<number> {
	const found = await collectDescendants(firestore, mainId);
	let all = [mainId, ...found.keys()];
	let ratings = await ratingsOf(firestore, all);
	// A rating of an answer that is already gone leads to the replies under that answer.
	const ghosts = await missingRated(firestore, ratings, new Set(all));
	if (ghosts.length > 0) {
		await walkDown(firestore, ghosts, 2, mainId, found);
		// The gone answers' own ids too: their replies' ratings and participants hang under them.
		all = [mainId, ...found.keys(), ...ghosts];
		ratings = await ratingsOf(firestore, all);
	}
	const ids = [...found.keys()];
	await deleteRefs(
		firestore,
		ratings.map((r) => r.ref),
	);
	await deleteRefs(
		firestore,
		await refsOf(all, (part) =>
			firestore.collection(Collections.votes).where('parentId', 'in', part),
		),
	);
	const participants = await refsOf(all, (part) =>
		firestore.collection(Collections.evaluationParticipants).where('parentId', 'in', part),
	);
	await deleteRefs(firestore, participants);
	await deleteNoticeState(firestore, all);
	await deleteHistory(firestore, ids);
	const subs = await refsOf(all, (part) =>
		firestore.collection(Collections.statementsSubscribe).where('statementId', 'in', part),
	);
	// The creator's subscription to the lesson is what lists the row in "removed": it stays until
	// the root is gone, so a delete that stopped half-way can be finished from the same row.
	const dropped = subs.filter((r) => r.id !== keepSubscriptionId);
	await deleteRefs(firestore, dropped);
	await deleteRefs(
		firestore,
		await refsOf(all, (part) =>
			firestore.collection(Collections.awaitingUsers).where('statementId', 'in', part),
		),
	);
	// Deepest first, so a child never outlives the parent whose trigger would update it.
	const deepestFirst = [...found.entries()].sort((a, b) => b[1] - a[1]).map(([id]) => id);
	await deleteRefs(
		firestore,
		deepestFirst.map((id) => statementsCollection(firestore).doc(id)),
	);

	return ids.length + ratings.length + participants.length + dropped.length;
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
	await deleteQuery(firestore, byMain(CLASS_NAME_CLAIMS_COLLECTION));
	await deleteNeedsGame(firestore, mainId);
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

/**
 * Deletes the lesson and everything it owns; the root statement last, then a sweep. `main` is
 * the lesson as the gate read it (already checked and marked as being deleted). Safe to run
 * again after a failure at any point.
 */
export async function deleteLesson(
	firestore: Firestore,
	main: Statement,
	actorUid: string,
	force = false,
): Promise<void> {
	const mainId = main.statementId;
	const assertStillDeletable = force ? assertForceDeletableLesson : assertDeletableLesson;
	if (belongsToOthers(main)) {
		throw new ClassroomError('failed-precondition', 'This is not a lesson');
	}
	await deleteLessonDocuments(firestore, main);
	const subscriptionId = `${actorUid}--${mainId}`;
	const root = statementsCollection(firestore).doc(mainId);
	for (let pass = 0; pass < MAX_PASSES; pass++) {
		// A restore or a start while the delete runs stops it before it goes any further.
		const reread = await root.get();
		if (!reread.exists) break;
		assertStillDeletable(reread.data() as Statement, actorUid);
		const touched = await purgePass(firestore, mainId, subscriptionId);
		if (touched === 0 && pass > 0) break;
	}
	await root.delete();
	// What students wrote while the delete ran, with its ratings.
	for (let sweep = 0; sweep < MAX_PASSES; sweep++) {
		if ((await purgePass(firestore, mainId, null)) === 0) break;
	}
	// And what a server still working for the game wrote.
	if (main.statementSettings?.classGameKind) await deleteNeedsGame(firestore, mainId);
}
