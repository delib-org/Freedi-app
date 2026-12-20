import type { Firestore } from 'firebase-admin/firestore';
import { Collections, lessonStatusOf } from '@freedi/shared-types';
import type {
	AppFeedbackLesson,
	ClassTable,
	Statement,
	StatementSubscription,
} from '@freedi/shared-types';
import { isWorkspaceAdmin, subscriptionRef, tableRef } from '../classroom/classroomAccess';
import { logError } from '../utils/errorHandling';

/**
 * What the server knows about the lesson the sender had open. Read here rather
 * than trusted from the client. The student's side in the debate is left out on
 * purpose: it is private even from classmates and says nothing about a bug.
 */

/** Firestore refuses `undefined`, so unknown details are left out of the object. */
function known<T extends object>(details: T): T {
	return Object.fromEntries(
		Object.entries(details).filter(([, value]) => value !== undefined && value !== ''),
	) as T;
}

async function tableNumberOf(
	firestore: Firestore,
	tableId: string | undefined,
): Promise<number | undefined> {
	if (!tableId) return undefined;
	const snap = await tableRef(firestore, tableId).get();

	return snap.exists ? (snap.data() as ClassTable).n : undefined;
}

async function readLesson(
	firestore: Firestore,
	statementId: string,
	uid: string,
): Promise<AppFeedbackLesson | undefined> {
	const [statementSnap, subscriptionSnap] = await Promise.all([
		firestore.collection(Collections.statements).doc(statementId).get(),
		subscriptionRef(firestore, statementId, uid).get(),
	]);
	if (!statementSnap.exists) return undefined;

	const lesson = statementSnap.data() as Statement;
	const subscription = subscriptionSnap.exists
		? (subscriptionSnap.data() as StatementSubscription)
		: undefined;
	const [isTeacher, tableNumber] = await Promise.all([
		isWorkspaceAdmin(firestore, statementId, uid, lesson),
		tableNumberOf(firestore, subscription?.tableId),
	]);
	const plan = lesson.statementSettings?.lessonPlan;
	const link = lesson.statementSettings?.classLesson;

	return known<AppFeedbackLesson>({
		title: lesson.statement,
		className: link?.className,
		lessonName: link?.lessonName,
		step: plan?.steps?.[plan.stepIndex],
		status: plan ? lessonStatusOf(plan) : undefined,
		role: isTeacher ? 'teacher' : subscription ? 'student' : 'visitor',
		teacherName: lesson.creator?.displayName,
		tableNumber,
	});
}

/** The lesson's details, or undefined. Never throws: feedback is worth sending without them. */
export async function loadFeedbackLesson(
	firestore: Firestore,
	statementId: string | undefined,
	uid: string,
): Promise<AppFeedbackLesson | undefined> {
	if (!statementId) return undefined;
	try {
		return await readLesson(firestore, statementId, uid);
	} catch (error) {
		logError(error, { operation: 'appFeedback.loadFeedbackLesson', userId: uid, statementId });

		return undefined;
	}
}
