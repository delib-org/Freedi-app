import type { Firestore } from 'firebase-admin/firestore';
import {
	CLASS_NAME_CLAIMS_COLLECTION,
	Collections,
	Role,
	STUDENT_NAME_MAX_LENGTH,
	tableAssignmentNameKey,
} from '@freedi/shared-types';
import type { StatementSubscription } from '@freedi/shared-types';
import { loadTables } from './classroomAccess';

/**
 * A student's name in a lesson: who has one, who is still in the lesson, and whose it is.
 * Shared by the student's own save, the teacher's fix, the seating and the way back.
 */

/** Trimmed, single spaces: the name as it is kept. Null when there is none, or it is too long. */
export function cleanName(value: unknown): string | null {
	const name = typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '';

	return name && name.length <= STUDENT_NAME_MAX_LENGTH ? name : null;
}

export function nameKeyOf(sub: StatementSubscription | undefined): string {
	return tableAssignmentNameKey(sub?.user?.displayName ?? '');
}

/** A student who is in the lesson now: not banned or waiting, and their seat did not move away. */
export function isActiveStudent(sub: StatementSubscription | undefined): boolean {
	return sub?.role === Role.member && typeof sub.seatMovedAt !== 'number';
}

/** The students who are seated and counted in a needs game: in the lesson, and with a name. */
export function isNamedStudent(sub: StatementSubscription | undefined): boolean {
	return isActiveStudent(sub) && nameKeyOf(sub) !== '';
}

export function nameClaimRef(firestore: Firestore, mainId: string, key: string) {
	return firestore
		.collection(CLASS_NAME_CLAIMS_COLLECTION)
		.doc(`${mainId}--${encodeURIComponent(key)}`);
}

/** The lesson's member subscriptions. */
export async function membersOfLesson(
	firestore: Firestore,
	mainId: string,
): Promise<StatementSubscription[]> {
	const { docs } = await firestore
		.collection(Collections.statementsSubscribe)
		.where('statementId', '==', mainId)
		.where('role', '==', Role.member)
		.get();

	return docs.map((doc) => doc.data() as StatementSubscription);
}

/** Another phone's student, or one without a device, already has the name. */
export async function isUsedInLesson(
	firestore: Firestore,
	mainId: string,
	uid: string,
	key: string,
): Promise<boolean> {
	const [members, tables] = await Promise.all([
		membersOfLesson(firestore, mainId),
		loadTables(firestore, mainId),
	]);
	const onPhone = members.some(
		(sub) => sub.userId !== uid && isActiveStudent(sub) && nameKeyOf(sub) === key,
	);

	return (
		onPhone ||
		tables.some((table) =>
			(table.noDeviceMembers ?? []).some(
				(member) => tableAssignmentNameKey(member.name ?? '') === key,
			),
		)
	);
}

/**
 * What the class's documents count: not those of a phone whose student went on elsewhere. It
 * may still have written after the move (a screen that closed, a queued offline write).
 */
export async function withoutRetired<T extends { uid: string }>(
	firestore: Firestore,
	mainId: string,
	docs: T[],
): Promise<T[]> {
	if (docs.length === 0) return docs;
	const retired = new Set(
		(await membersOfLesson(firestore, mainId))
			.filter((sub) => !isActiveStudent(sub))
			.map(({ userId }) => userId),
	);

	return docs.filter(({ uid }) => !retired.has(uid));
}
