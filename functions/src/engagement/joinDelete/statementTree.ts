import { HttpsError } from 'firebase-functions/v2/https';
import type { Firestore } from 'firebase-admin/firestore';
import { Collections, Statement, StatementType } from '@freedi/shared-types';
import { MAX_TREE_DEPTH, MAX_TREE_DOCS, PARENTS_PER_QUERY, WRITE_BATCH_SIZE } from './constants';
import { isStatementId } from './treeDeleteAccess';

/**
 * What `fn_joinDeleteStatementTree` refuses to remove, and how it collects and
 * removes the rest.
 *
 * Refusals mirror the `allow delete` exclusions of /statements in
 * firestore.rules (Agora text, join-class replies and homes, agreement
 * ballots), plus the other join-class markers (lessons, table answers): those
 * have their own server paths, and the Join cleanup must never be a way round
 * them. A refusal anywhere in the tree refuses the whole call, before any
 * delete, so nothing is left half removed.
 */

type StatementData = Record<string, unknown>;

/** Why a statement may not be deleted here, or null when it may. */
export function protectedReason(data: StatementData): string | null {
	const settings = (data.statementSettings ?? {}) as StatementData;
	if (data.agoraSessionId != null) return 'agora';
	if (data.classReply != null) return 'class-reply';
	if (settings.classHome != null) return 'class-home';
	if (settings.classLesson != null) return 'class-lesson';
	if (data.classTable != null) return 'class-table';
	if ('agreementBallot' in data) return 'agreement-ballot';

	return null;
}

function refuse(reason: string, statementId: string): never {
	throw new HttpsError('failed-precondition', `Statement cannot be deleted here (${reason})`, {
		reason,
		statementId,
	});
}

/**
 * The target itself: an answer (option) or a sub-question, never a root, never
 * a protected statement. Join main questions are caught by the tree walk (they
 * hold sub-questions) and by `assertNotJoinMain`.
 */
export function assertDeletableTarget(target: Statement): void {
	const reason = protectedReason(target as unknown as StatementData);
	if (reason) refuse(reason, target.statementId);
	if (!isStatementId(target.parentId)) refuse('root', target.statementId);
	if (
		target.statementType !== StatementType.option &&
		target.statementType !== StatementType.question
	) {
		refuse('unsupported-type', target.statementId);
	}
}

/**
 * A question somebody opened as a Join workspace (`openedInJoin` on the
 * subscription the hub writes) is a main question, even when it has no
 * sub-questions yet. The caller's and the creator's subscriptions are checked.
 */
export async function assertNotJoinMain(
	firestore: Firestore,
	uid: string,
	target: Statement,
): Promise<void> {
	if (target.statementType !== StatementType.question) return;
	const subscriptions = firestore.collection(Collections.statementsSubscribe);
	const owners = [...new Set([uid, target.creatorId].filter((id): id is string => !!id))];
	const snaps = await firestore.getAll(
		...owners.map((owner) => subscriptions.doc(`${owner}--${target.statementId}`)),
	);
	if (snaps.some((snap) => snap.exists && snap.data()?.openedInJoin != null)) {
		refuse('join-main', target.statementId);
	}
}

function chunk<T>(items: readonly T[], size: number): T[][] {
	const out: T[][] = [];
	for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));

	return out;
}

async function childrenOf(
	firestore: Firestore,
	parentIds: readonly string[],
): Promise<Array<{ id: string; data: StatementData }>> {
	const statements = firestore.collection(Collections.statements);
	const snaps = await Promise.all(
		chunk(parentIds, PARENTS_PER_QUERY).map((group) =>
			statements.where('parentId', 'in', group).get(),
		),
	);

	return snaps.flatMap((snap) =>
		snap.docs.map((doc) => ({ id: doc.id, data: (doc.data() ?? {}) as StatementData })),
	);
}

/**
 * Every descendant of `rootId` by `parentId`, one array per level (shallowest
 * first). Refuses, before anything is deleted, a tree that holds a question
 * (the target is then a hub, not a sub-question or an answer), a protected
 * statement, more than MAX_TREE_DEPTH levels or more than MAX_TREE_DOCS docs.
 */
export async function collectDescendantLevels(
	firestore: Firestore,
	rootId: string,
): Promise<string[][]> {
	const levels: string[][] = [];
	const seen = new Set<string>([rootId]);
	let parents: string[] = [rootId];
	let total = 1;

	for (let depth = 0; parents.length > 0; depth++) {
		const children = (await childrenOf(firestore, parents)).filter(({ id }) => !seen.has(id));
		if (children.length === 0) break;
		if (depth >= MAX_TREE_DEPTH) refuse('too-deep', rootId);
		total += children.length;
		if (total > MAX_TREE_DOCS) refuse('too-large', rootId);

		for (const { id, data } of children) {
			if (data.statementType === StatementType.question) refuse('contains-question', id);
			const reason = protectedReason(data);
			if (reason) refuse(reason, id);
			seen.add(id);
		}
		parents = children.map(({ id }) => id);
		levels.push(parents);
	}

	return levels;
}

/** Delete in order, WRITE_BATCH_SIZE per batch. Callers pass deepest first, the target last. */
export async function deleteStatements(
	firestore: Firestore,
	orderedIds: readonly string[],
): Promise<void> {
	const statements = firestore.collection(Collections.statements);
	for (const group of chunk(orderedIds, WRITE_BATCH_SIZE)) {
		const batch = firestore.batch();
		group.forEach((id) => batch.delete(statements.doc(id)));
		await batch.commit();
	}
}
