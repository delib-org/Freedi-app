import { onCall, CallableRequest } from 'firebase-functions/v2/https';
import type { Firestore, Transaction } from 'firebase-admin/firestore';
import { cleanClassName, cleanLessonName, functionConfig } from '@freedi/shared-types';
import type {
	AgoraClass,
	ClassStartLessonRequest,
	ClassStartLessonResponse,
	Statement,
	User,
} from '@freedi/shared-types';
import { db } from '../db';
import { RATE_BUDGETS } from '../config/rateBudgets';
import { enforceCallableRateLimit } from '../utils/rateLimit';
import { requireId, requireUid } from './classroomAccess';
import { ClassroomError, toHttpsError } from './classroomErrors';
import { classHomeTarget, classRef, classTargetFromDoc, teacherHomeTarget } from './classHome';
import { requireApprovedTeacher } from '../agora/libraryAccess';
import { actorUserOf, loadOwnGame, loadOwnPlan } from './classPlanAccess';
import { requireGameSnapshot } from './cloneLesson';
import { startLessonUnderHome } from './startLesson';
import type { StartLessonDeps } from './startLesson';

/**
 * `classStartLesson` (IA docs/ia/join-class-lesson-plan.md 9.2): plays a prepared
 * game with a class. The caller must own the plan and the game; with a `classId`
 * the caller must teach that Agora class and the class must be active. The lesson
 * goes under the class home (`jcClass_{classId}`), or under the caller's teacher
 * home (`jcTeacher_{uid}`) when `classId` is null. See startLesson.ts for the
 * transaction. A retry with the same `newMainId` returns the same lesson.
 */

/** Joins the game's title and the class's name in the default lesson name ("בריונות עם ט׳3"). */
const LESSON_NAME_WITH = 'עם';

/**
 * The name stored on the lesson: the teacher's `lessonName` (one line, trimmed, capped), or,
 * when an old client sent none (or only blanks), "<game title> עם <class name>" / the game title.
 */
export function lessonNameOf(raw: unknown, gameTitle: string, className: string): string {
	const given = cleanLessonName(raw);
	if (given) return given;
	const cls = cleanClassName(className);
	const title = gameTitle.trim();

	return cleanLessonName(cls ? `${title} ${LESSON_NAME_WITH} ${cls}` : title);
}

/** Teachers start lessons from a Google account; an anonymous account must not mint lessons (audit S9). */
export function requireTeacherAccount(actor: User): void {
	if (actor.isAnonymous === true) {
		throw new ClassroomError('permission-denied', 'Sign in with a teacher account first');
	}
}

function requireStartIds(req: ClassStartLessonRequest | undefined): void {
	requireId(req?.planId, 'planId');
	requireId(req?.gameId, 'gameId');
	requireId(req?.newMainId, 'newMainId');
	requireClassId(req?.classId);
}

function requireClassId(value: unknown): string | null {
	if (value === null || value === undefined) return null;

	return requireId(value, 'classId');
}

export interface StartLessonCallDeps extends StartLessonDeps {
	/**
	 * Agora's approval gate (requireApprovedTeacher), required for the CLASS path:
	 * a teacher whose approval was revoked neither starts class lessons nor regains
	 * home admin through the re-sync. The teacher-home path (no class) stays open to
	 * any signed-in teacher. Missing on the class path = refused (fail closed).
	 */
	assertApprovedTeacher?: () => Promise<void>;
}

export async function startLesson(
	firestore: Firestore,
	actor: User,
	req: ClassStartLessonRequest,
	deps: StartLessonCallDeps = {},
): Promise<ClassStartLessonResponse> {
	const planId = requireId(req?.planId, 'planId');
	const gameId = requireId(req?.gameId, 'gameId');
	const newMainId = requireId(req?.newMainId, 'newMainId');
	const classId = requireClassId(req?.classId);
	// Teachers start lessons from a Google account (the teacher routes require
	// one); an anonymous account must not mint lessons, homes and class codes
	// (audit S9).
	requireTeacherAccount(actor);

	if (classId) {
		if (!deps.assertApprovedTeacher) {
			throw new ClassroomError('permission-denied', 'Teacher approval could not be checked');
		}
		await deps.assertApprovedTeacher();
	}

	// Ownership first: nothing of the game is used for someone else.
	await loadOwnPlan(firestore, actor.uid, planId);
	const game = await loadOwnGame(firestore, actor.uid, planId, gameId);
	const snapshot = requireGameSnapshot(game.snapshot);
	const target = classId
		? await classHomeTarget(firestore, actor.uid, classId)
		: teacherHomeTarget(actor);
	if (!game.title?.trim()) throw new ClassroomError('failed-precondition', 'The game has no name');

	return startLessonUnderHome(
		firestore,
		{
			actor,
			target,
			newMainId,
			title: game.title,
			snapshot,
			classLesson: {
				planId,
				gameId,
				classId: target.classId,
				className: cleanClassName(target.className),
				lessonName: lessonNameOf(req?.lessonName, game.title, target.className),
			},
			refreshTarget: classId
				? async (tx: Transaction) => {
						const snap = await tx.get(classRef(firestore, classId));

						return classTargetFromDoc(
							classId,
							actor.uid,
							snap.exists ? (snap.data() as AgoraClass) : undefined,
						);
					}
				: undefined,
			isRetryOf: (found: Statement) =>
				found.creatorId === actor.uid &&
				found.statementSettings?.classLesson?.gameId === gameId &&
				found.statementSettings?.classLesson?.planId === planId,
		},
		deps,
	);
}

export const classStartLesson = onCall(
	{ region: functionConfig.region },
	async (request: CallableRequest<ClassStartLessonRequest>): Promise<ClassStartLessonResponse> => {
		let uid: string | undefined;
		try {
			uid = requireUid(request);
			const actor = actorUserOf(request, uid);
			// Cheap refusals first: an anonymous account or a malformed request must not
			// spend the global daily counter every teacher shares (class pentest H-3).
			requireTeacherAccount(actor);
			requireStartIds(request.data);
			await enforceCallableRateLimit(request, RATE_BUDGETS.classStartLesson, uid);

			return await startLesson(db, actor, request.data, {
				assertApprovedTeacher: async () => {
					await requireApprovedTeacher(request);
				},
			});
		} catch (error) {
			throw toHttpsError(error, {
				operation: 'classroom.classStartLesson',
				userId: uid,
				metadata: {
					planId: request.data?.planId,
					gameId: request.data?.gameId,
					classId: request.data?.classId,
					newMainId: request.data?.newMainId,
				},
			});
		}
	},
);
