import { FieldPath, FieldValue } from 'firebase-admin/firestore';
import type { Firestore, DocumentReference } from 'firebase-admin/firestore';
import {
	Collections,
	StatementType,
	getReadMarksId,
	isHomeId,
	readMarksSpaceOf,
} from '@freedi/shared-types';
import type { ReadMark, ReadMarks, Statement } from '@freedi/shared-types';
import { logError } from '../utils/errorHandling';

/** gRPC status code Firestore uses when an update targets a missing doc. */
const NOT_FOUND_CODE = 5;
const TOP_PARENT = 'top';

interface CounterUpdate {
	ref: DocumentReference;
	data: Record<string, FieldValue>;
}

/**
 * Chat messages and answers count. Paragraphs (the body of a statement),
 * questions, groups and every other kind do not.
 */
export function isCountableMessage(statement: Pick<Statement, 'statementType'>): boolean {
	return (
		statement.statementType === StatementType.statement ||
		statement.statementType === StatementType.option
	);
}

/**
 * Every real statement doc above this one: parents plus parentId, without
 * duplicates, the "top" sentinel or the statement itself.
 */
export function counterAncestorIds(
	statement: Pick<Statement, 'statementId' | 'parentId' | 'parents'>,
): string[] {
	const ids = new Set<string>([...(statement.parents ?? []), statement.parentId]);
	ids.delete(TOP_PARENT);
	ids.delete(statement.statementId);

	return [...ids].filter((id) => typeof id === 'string' && id.length > 0);
}

function isNotFound(error: unknown): boolean {
	return (error as { code?: number | string })?.code === NOT_FOUND_CODE;
}

/** One batch. If a doc is missing the whole batch fails, so retry one by one. */
async function commitUpdates(
	db: Firestore,
	updates: CounterUpdate[],
	operation: string,
	statementId: string,
): Promise<void> {
	if (updates.length === 0) return;
	try {
		const batch = db.batch();
		updates.forEach(({ ref, data }) => batch.update(ref, data));
		await batch.commit();
	} catch {
		const results = await Promise.allSettled(updates.map(({ ref, data }) => ref.update(data)));
		results.forEach((result) => {
			if (result.status === 'rejected' && !isNotFound(result.reason)) {
				logError(result.reason, { operation, statementId });
			}
		});
	}
}

/** The sender's subscription to the space itself, where Home reads how far they have read it. */
async function senderSpaceUpdates(
	db: Firestore,
	senderId: string,
	spaceId: string,
): Promise<CounterUpdate[]> {
	const ref = db.collection(Collections.statementsSubscribe).doc(`${senderId}--${spaceId}`);
	const snapshot = await ref.get();

	return snapshot.exists ? [{ ref, data: { seenMessageCount: FieldValue.increment(1) } }] : [];
}

/**
 * +1 on the marks the sender already has for the levels above their message.
 * Adds no mark: a level they never opened stays unmarked. In a transaction, so
 * a mark dropped at the cap meanwhile does not come back half empty.
 */
async function raiseSenderReadMarks(
	db: Firestore,
	senderId: string,
	spaceId: string,
	levelIds: string[],
): Promise<void> {
	const ref = db.collection(Collections.readMarks).doc(getReadMarksId(senderId, spaceId));
	await db.runTransaction(async (transaction) => {
		const seen = ((await transaction.get(ref)).data() as ReadMarks | undefined)?.seen ?? {};
		const marked = levelIds.filter((id) => seen[id] !== undefined);
		if (marked.length === 0) return;
		const now = Date.now();
		transaction.update(
			ref,
			'lastUpdate',
			now,
			...marked.flatMap((id) => [
				new FieldPath('seen', id),
				{ count: seen[id].count + 1, at: now } satisfies ReadMark,
			]),
		);
	});
}

/**
 * A new chat message or answer: +1 on `descendantMessageCount` of every
 * ancestor, and +1 on how far the sender has read each ancestor they opened
 * before (so they never see their own message as unread). Never throws.
 */
export async function recordMessageCreated(db: Firestore, statement: Statement): Promise<void> {
	const operation = 'unread.recordMessageCreated';
	try {
		if (!isCountableMessage(statement)) return;
		const ancestorIds = counterAncestorIds(statement);
		if (ancestorIds.length === 0) return;

		const updates: CounterUpdate[] = ancestorIds.map((id) => ({
			ref: db.collection(Collections.statements).doc(id),
			data: { descendantMessageCount: FieldValue.increment(1) },
		}));

		const { creatorId } = statement;
		const logSenderError = (error: unknown): void =>
			logError(error, { operation: `${operation}.sender`, statementId: statement.statementId });
		const spaceId = readMarksSpaceOf(statement);
		if (creatorId && spaceId) {
			// Before the counters: a tab that sees the new counter marks itself read up
			// to it, and a raise after that would count this message twice.
			const levelIds = ancestorIds.filter((id) => id !== spaceId);
			await raiseSenderReadMarks(db, creatorId, spaceId, levelIds).catch(logSenderError);
			updates.push(
				...(await senderSpaceUpdates(db, creatorId, spaceId).catch((error: unknown) => {
					logSenderError(error);

					return [];
				})),
			);
		}

		await commitUpdates(db, updates, operation, statement.statementId);
	} catch (error) {
		logError(error, { operation, statementId: statement?.statementId });
	}
}

/** A deleted chat message or answer: -1 on every ancestor still there. Never throws. */
export async function recordMessageDeleted(db: Firestore, statement: Statement): Promise<void> {
	const operation = 'unread.recordMessageDeleted';
	try {
		if (!isCountableMessage(statement)) return;
		// A class or teacher home keeps its count when a lesson is deleted for good: the count only
		// ever rises there, so a teacher's seen count can never sit above it and hide new messages.
		const updates: CounterUpdate[] = counterAncestorIds(statement)
			.filter((id) => !isHomeId(id))
			.map((id) => ({
				ref: db.collection(Collections.statements).doc(id),
				data: { descendantMessageCount: FieldValue.increment(-1) },
			}));

		await commitUpdates(db, updates, operation, statement.statementId);
	} catch (error) {
		logError(error, { operation, statementId: statement?.statementId });
	}
}
