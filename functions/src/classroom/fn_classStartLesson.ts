import { onCall, CallableRequest } from 'firebase-functions/v2/https';
import type { Firestore, Transaction } from 'firebase-admin/firestore';
import {
	cleanClassName,
	cleanExtraTitle,
	cleanLessonName,
	composeLessonName,
	functionConfig,
	lessonNameBase,
	planReadiness,
} from '@freedi/shared-types';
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
import { actorUserOf, requireTeacherAccount } from './classPlanAccess';
import { loadStartable, startGuards } from './planLibrary';
import { requireGameSnapshot } from './cloneLesson';
import { startLessonUnderHome } from './startLesson';
import type { StartLessonDeps } from './startLesson';

/**
 * `classStartLesson` (IA docs/ia/join-class-lesson-plan.md 9.2): plays a prepared
 * game with a class. The caller must own the plan and the game, or a system admin does
 * (the games library, planLibrary.ts); with a `classId`
 * the caller must teach that Agora class and the class must be active. The lesson
 * goes under the class home (`jcClass_{classId}`), or under the caller's teacher
 * home (`jcTeacher_{uid}`) when `classId` is null. With no `classId` the request may
 * carry `className`: the name of a class of the teacher's own, kept on the lesson and
 * nowhere else (docs/ia/join-class-teacher-home.md 13). See startLesson.ts for the
 * transaction. A retry with the same `newMainId` returns the same lesson.
 */

export interface NamedLesson {
	lessonName: string;
	/** Present only when the name was composed here ('' = the teacher added none). */
	extraTitle?: string;
}

/**
 * The name stored on the lesson. An older client sends a whole `lessonName`: kept as it is
 * (one line, trimmed, capped). Otherwise "<plan> - <class> - <extraTitle>", composed here so
 * every screen reads one ready name; the extra title is then stored beside it too.
 */
export function namedLesson(
	req: Pick<ClassStartLessonRequest, 'lessonName' | 'extraTitle'> | undefined,
	base: string,
	className: string,
): NamedLesson {
	const given = cleanLessonName(req?.lessonName);
	if (given) return { lessonName: given };

	return {
		lessonName: composeLessonName(base, className, req?.extraTitle),
		extraTitle: cleanExtraTitle(req?.extraTitle),
	};
}

/** The class name on the lesson: the school class's, or the teacher's own typed name. */
export function lessonClassName(
	classId: string | null,
	targetName: string,
	typed: unknown,
): string {
	if (classId) return cleanClassName(targetName);

	return typeof typed === 'string' ? cleanClassName(typed) : '';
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

	// Ownership first: a plan that is neither hers nor in the games library gives nothing.
	const { plan, game } = await loadStartable(firestore, actor.uid, planId, gameId);
	const snapshot = requireGameSnapshot(game.snapshot);
	const target = classId
		? await classHomeTarget(firestore, actor.uid, classId)
		: teacherHomeTarget(actor);
	if (!planReadiness({ title: plan.title ?? '', snapshot }).ready) {
		throw new ClassroomError('failed-precondition', 'The plan is not ready', 'plan-not-ready');
	}
	if (!game.title?.trim()) throw new ClassroomError('failed-precondition', 'The game has no name');
	const className = lessonClassName(classId, target.className, req?.className);

	return startLessonUnderHome(
		firestore,
		{
			actor,
			target,
			newMainId,
			title: game.title,
			snapshot,
			guardRefs: startGuards(firestore, planId, gameId),
			classLesson: {
				planId,
				gameId,
				classId: target.classId,
				className,
				...namedLesson(req, lessonNameBase(plan.title ?? '', game.title), className),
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
