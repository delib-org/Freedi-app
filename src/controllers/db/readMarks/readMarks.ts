import { deleteField, FieldPath, getDoc, runTransaction } from 'firebase/firestore';
import {
	Collections,
	getReadMarksId,
	type ReadMark,
	type ReadMarks,
	readMarksSpaceOf,
	readMarksToDrop,
} from '@freedi/shared-types';
import { FireStore } from '@/controllers/db/config';
import { recordSeenOnSubscription } from '@/controllers/db/subscriptions/setSubscriptions';
import { store } from '@/redux/store';
import { setSeenMessageCounts, statementSelector } from '@/redux/statements/statementsSlice';
import { createDocRef, getCurrentTimestamp } from '@/utils/firebaseUtils';
import { logError } from '@/utils/errorHandling';

const PERMISSION_DENIED = 'permission-denied';

/** `${userId}--${topParentId}` already fetched this session. */
const fetchedSpaces = new Set<string>();

function logUnlessDenied(error: unknown, context: Parameters<typeof logError>[1]): void {
	if ((error as { code?: string })?.code !== PERMISSION_DENIED) logError(error, context);
}

/**
 * Brings what this person has read in one space into Redux, so cards below the
 * top level can show unread numbers. One document, once per space per session;
 * later changes reach Redux through markStatementRead.
 */
export async function fetchReadMarks(userId: string, topParentId: string): Promise<void> {
	const marksId = getReadMarksId(userId, topParentId);
	if (fetchedSpaces.has(marksId)) return;
	fetchedSpaces.add(marksId);

	try {
		const snapshot = await getDoc(createDocRef(Collections.readMarks, marksId));
		const seen = (snapshot.data() as ReadMarks | undefined)?.seen ?? {};
		const marks = Object.entries(seen).map(([statementId, mark]) => ({
			statementId,
			seenMessageCount: mark.count,
		}));
		if (marks.length > 0) store.dispatch(setSeenMessageCounts(marks));
	} catch (error) {
		fetchedSpaces.delete(marksId);
		logUnlessDenied(error, {
			operation: 'readMarks.fetchReadMarks',
			userId,
			metadata: { topParentId },
		});
	}
}

/** Stores the mark unless a higher one is there already; returns the count that stands. */
async function saveReadMark(
	userId: string,
	topParentId: string,
	statementId: string,
	count: number,
): Promise<number> {
	const marksRef = createDocRef(Collections.readMarks, getReadMarksId(userId, topParentId));

	return runTransaction(FireStore, async (transaction) => {
		const snapshot = await transaction.get(marksRef);
		const now = getCurrentTimestamp();
		const mark: ReadMark = { count, at: now };
		if (!snapshot.exists()) {
			const marks: ReadMarks = {
				userId,
				topParentId,
				seen: { [statementId]: mark },
				lastUpdate: now,
			};
			transaction.set(marksRef, marks);

			return count;
		}

		const { seen } = snapshot.data() as ReadMarks;
		const stored = seen[statementId];
		if (stored && stored.count >= count) return stored.count;

		const dropped = readMarksToDrop(seen, statementId);
		// Field paths, not dotted text: an id may hold any character.
		transaction.update(
			marksRef,
			'lastUpdate',
			now,
			new FieldPath('seen', statementId),
			mark,
			...dropped.flatMap((id) => [new FieldPath('seen', id), deleteField()]),
		);

		return count;
	});
}

/**
 * Marks a statement as read up to `messageCount`, the counter the person sees
 * now. A stale tab or device never lowers what is stored. Returns false only
 * when nothing could be recorded yet (a space whose subscription is still being
 * created), so the caller may try again.
 */
export async function markStatementRead(
	statementId: string,
	userId: string,
	messageCount: number = 0,
): Promise<boolean> {
	const statement = statementSelector(statementId)(store.getState());
	const topParentId = statement && readMarksSpaceOf(statement);
	if (!topParentId) return recordSeenOnSubscription(statementId, userId, messageCount);

	try {
		const seen = await saveReadMark(userId, topParentId, statementId, messageCount);
		// 0 included: later messages then show a number
		store.dispatch(setSeenMessageCounts([{ statementId, seenMessageCount: seen }]));
	} catch (error) {
		logUnlessDenied(error, { operation: 'readMarks.markStatementRead', userId, statementId });
	}

	return true;
}

/**
 * Clears a card's unread number when it opens without its own screen (the
 * answer chat sheet): marks it read with the counter the store holds now.
 */
export function markStatementSeen(statementId: string, userId: string | undefined): void {
	if (!userId) return;
	const count = statementSelector(statementId)(store.getState())?.descendantMessageCount;
	void markStatementRead(statementId, userId, count);
}
