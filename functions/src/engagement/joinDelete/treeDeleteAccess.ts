import { HttpsError } from 'firebase-functions/v2/https';
import type { Firestore } from 'firebase-admin/firestore';
import {
	Collections,
	JOIN_DELETE_STATEMENT_ID_PATTERN,
	JoinDelegate,
	Role,
	Statement,
	StatementType,
	getJoinDelegateId,
} from '@freedi/shared-types';
import { MAX_ANCESTOR_IDS, MAX_ANCESTOR_LEVELS, ROOT_PARENT_ID } from './constants';

/**
 * Who may delete a statement tree through `fn_joinDeleteStatementTree`.
 *
 *   creator   — wrote the target statement (a participant removing their own answer).
 *   admin     — holds `admin` / `statement-creator` on the target or on ANY
 *               ancestor (`statementsSubscribe/{uid}--{id}`). firestore.rules
 *               only looks at the parent and the top statement, which leaves the
 *               admin of a main question nested under another root unable to
 *               clean up below its sub-questions.
 *   delegate  — a Join delegate of the answer's question with the solution
 *               scope matching the answer (`creatorRole: admin` → organizer
 *               solutions, anything else → participant solutions). Answers only.
 *
 * System admins are NOT a path here: the callable is for Join's own cleanup and
 * grants nothing a question's own people do not already hold.
 */
export type TreeDeleteAuthPath = 'creator' | 'admin' | 'delegate';

type DelegatePermissionKey = keyof JoinDelegate['permissions'];

/** A value that can name a statement document (no path separators, not the root marker). */
export function isStatementId(value: unknown): value is string {
	return (
		typeof value === 'string' &&
		value !== ROOT_PARENT_ID &&
		JOIN_DELETE_STATEMENT_ID_PATTERN.test(value) &&
		value.length > 0
	);
}

function isAdminRole(role: unknown): boolean {
	return role === Role.admin || role === Role.creator;
}

/** The ids a statement names as its ancestors: parentId, `parents`, `topParentId`. */
function listedAncestors(statement: Partial<Statement>): unknown[] {
	return [statement.parentId, ...(statement.parents ?? []), statement.topParentId];
}

/**
 * The target's ancestors, nearest first: the parentId chain walked up to
 * MAX_ANCESTOR_LEVELS documents, plus the `parents` / `topParentId` every level
 * lists. Capped at MAX_ANCESTOR_IDS ids; a cycle in parentId stops the walk.
 */
export async function collectAncestorIds(
	firestore: Firestore,
	target: Statement,
): Promise<string[]> {
	const ids: string[] = [];
	const add = (id: unknown): void => {
		if (!isStatementId(id) || id === target.statementId || ids.includes(id)) return;
		if (ids.length < MAX_ANCESTOR_IDS) ids.push(id);
	};
	listedAncestors(target).forEach(add);

	const walked = new Set<string>([target.statementId]);
	let parentId: unknown = target.parentId;
	for (let level = 0; level < MAX_ANCESTOR_LEVELS; level++) {
		if (!isStatementId(parentId) || walked.has(parentId)) break;
		walked.add(parentId);
		const snap = await firestore.collection(Collections.statements).doc(parentId).get();
		if (!snap.exists) break;
		const parent = snap.data() as Partial<Statement>;
		listedAncestors(parent).forEach(add);
		parentId = parent.parentId;
	}

	return ids;
}

async function holdsAdminRole(
	firestore: Firestore,
	uid: string,
	statementIds: string[],
): Promise<boolean> {
	const subscriptions = firestore.collection(Collections.statementsSubscribe);
	const refs = statementIds.map((id) => subscriptions.doc(`${uid}--${id}`));
	const snaps = await firestore.getAll(...refs);

	return snaps.some((snap) => snap.exists && isAdminRole(snap.data()?.role));
}

/** Mirrors firestore.rules `checkJoinDelegate`: the delegate doc is keyed by the answer's question. */
async function isSolutionDelegate(
	firestore: Firestore,
	uid: string,
	answer: Statement,
): Promise<boolean> {
	if (answer.statementType !== StatementType.option || !isStatementId(answer.parentId)) {
		return false;
	}
	const key: DelegatePermissionKey =
		answer.creatorRole === Role.admin
			? 'canManageOrganizerSolutions'
			: 'canManageParticipantSolutions';
	const snap = await firestore
		.collection(Collections.joinDelegates)
		.doc(getJoinDelegateId(answer.parentId, uid))
		.get();
	if (!snap.exists) return false;
	const delegate = snap.data() as Partial<JoinDelegate>;

	return delegate.permissions?.[key] === true;
}

/**
 * Resolve how `uid` may delete `target`, or throw `permission-denied`. Costs at
 * most MAX_ANCESTOR_LEVELS statement reads, one subscription `getAll` and one
 * delegate read — before anything under the target is read.
 */
export async function assertMayDeleteTree(
	firestore: Firestore,
	uid: string,
	target: Statement,
): Promise<TreeDeleteAuthPath> {
	if (target.creatorId === uid) return 'creator';

	const ancestors = await collectAncestorIds(firestore, target);
	if (await holdsAdminRole(firestore, uid, [target.statementId, ...ancestors])) return 'admin';

	if (await isSolutionDelegate(firestore, uid, target)) return 'delegate';

	throw new HttpsError('permission-denied', 'You are not allowed to delete this statement');
}
