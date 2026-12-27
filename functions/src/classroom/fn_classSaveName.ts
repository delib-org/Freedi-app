import { onCall, CallableRequest } from 'firebase-functions/v2/https';
import type { Firestore } from 'firebase-admin/firestore';
import {
	CLASS_NAME_CLAIMS_COLLECTION,
	STUDENT_NAME_MAX_LENGTH,
	Collections,
	Role,
	functionConfig,
	tableAssignmentNameKey,
} from '@freedi/shared-types';
import type {
	ClassSaveNameRequest,
	ClassSaveNameResponse,
	StatementSubscription,
} from '@freedi/shared-types';
import { db } from '../db';
import { RATE_BUDGETS } from '../config/rateBudgets';
import { loadMain, loadTables, requireId, requireUid, subscriptionRef } from './classroomAccess';
import { ClassroomError, toHttpsError } from './classroomErrors';
import { enforceClassRateLimit } from './classroomRateLimit';
import { assertLessonNotEnded } from './lessonStatusGuard';

/**
 * `classSaveName`: a student takes a name in a lesson. No two active students of one lesson
 * keep the same name, which a phone cannot check (it may not read the class list).
 *
 * Two students sending the same name at the same moment both pass the look at the class, so
 * the write goes through one claim doc per lesson and name: the transaction of the second one
 * is run again and finds the first. A claim is only believed while its holder still has the
 * name, so it never has to be released.
 */

/** Trimmed, single spaces: the name as it is kept. */
function cleanName(value: unknown): string {
	const name = typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '';
	if (!name || name.length > STUDENT_NAME_MAX_LENGTH) {
		throw new ClassroomError('invalid-argument', 'name is required');
	}

	return name;
}

function keyOfSubscription(sub: StatementSubscription | undefined): string {
	return tableAssignmentNameKey(sub?.user?.displayName ?? '');
}

/** A student who is in the lesson now: not banned or waiting, and their seat did not move away. */
function isActiveStudent(sub: StatementSubscription | undefined): boolean {
	return sub?.role === Role.member && typeof sub.seatMovedAt !== 'number';
}

function nameTaken(): ClassroomError {
	return new ClassroomError('already-exists', 'This name is already taken', 'name-taken');
}

/** Another phone's student, or one without a device, already has the name. */
async function isUsedInLesson(
	firestore: Firestore,
	mainId: string,
	uid: string,
	key: string,
): Promise<boolean> {
	const [members, tables] = await Promise.all([
		firestore
			.collection(Collections.statementsSubscribe)
			.where('statementId', '==', mainId)
			.where('role', '==', Role.member)
			.get(),
		loadTables(firestore, mainId),
	]);
	const onPhone = members.docs
		.map((doc) => doc.data() as StatementSubscription)
		.some((sub) => sub.userId !== uid && isActiveStudent(sub) && keyOfSubscription(sub) === key);

	return (
		onPhone ||
		tables.some((table) =>
			(table.noDeviceMembers ?? []).some(
				(member) => tableAssignmentNameKey(member.name ?? '') === key,
			),
		)
	);
}

/** The caller's own subscription may take `key`: it has no name, or the teacher asked for one. */
function mayName(sub: StatementSubscription | undefined, key: string): void {
	if (!sub) throw new ClassroomError('not-found', 'Join the lesson first');
	if (sub.role === Role.banned) {
		throw new ClassroomError('permission-denied', 'You cannot join this lesson');
	}
	const current = keyOfSubscription(sub);
	if (current && current !== key && sub.renameRequested !== true) {
		throw new ClassroomError('failed-precondition', 'The name is set', 'name-already-set');
	}
}

export async function saveName(
	firestore: Firestore,
	uid: string,
	req: ClassSaveNameRequest,
	now: () => number = Date.now,
): Promise<ClassSaveNameResponse> {
	const mainId = requireId(req?.mainId, 'mainId');
	const name = cleanName(req?.name);
	const key = tableAssignmentNameKey(name);
	assertLessonNotEnded(await loadMain(firestore, mainId));
	const ownRef = subscriptionRef(firestore, mainId, uid);
	// Before the look at the class: nobody else may learn which names are in the lesson.
	mayName((await ownRef.get()).data() as StatementSubscription | undefined, key);
	if (await isUsedInLesson(firestore, mainId, uid, key)) throw nameTaken();

	const claimRef = firestore
		.collection(CLASS_NAME_CLAIMS_COLLECTION)
		.doc(`${mainId}--${encodeURIComponent(key)}`);
	await firestore.runTransaction(async (tx) => {
		const [own, claim] = await Promise.all([tx.get(ownRef), tx.get(claimRef)]);
		mayName(own.data() as StatementSubscription | undefined, key);
		const holderId = (claim.data() as { uid?: string } | undefined)?.uid;
		if (holderId && holderId !== uid) {
			const holder = (await tx.get(subscriptionRef(firestore, mainId, holderId))).data() as
				| StatementSubscription
				| undefined;
			if (isActiveStudent(holder) && keyOfSubscription(holder) === key) throw nameTaken();
		}
		const at = now();
		tx.set(claimRef, { mainId, uid, lastUpdate: at });
		tx.update(ownRef, { 'user.displayName': name, renameRequested: false, lastUpdate: at });
	});

	return { name };
}

export const classSaveName = onCall(
	{ region: functionConfig.region },
	async (request: CallableRequest<ClassSaveNameRequest>): Promise<ClassSaveNameResponse> => {
		let uid: string | undefined;
		try {
			uid = requireUid(request);
			await enforceClassRateLimit(
				request,
				RATE_BUDGETS.classSaveName,
				uid,
				request.data?.mainId,
				'mainId',
			);

			return await saveName(db, uid, request.data);
		} catch (error) {
			throw toHttpsError(error, {
				operation: 'classroom.classSaveName',
				userId: uid,
				statementId: request.data?.mainId,
			});
		}
	},
);
