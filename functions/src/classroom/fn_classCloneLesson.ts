import { onCall, CallableRequest } from 'firebase-functions/v2/https';
import type { DocumentReference, Firestore } from 'firebase-admin/firestore';
import { Collections, functionConfig } from '@freedi/shared-types';
import type {
	ClassCloneLessonRequest,
	ClassCloneLessonResponse,
	ClassLessonLink,
	Statement,
	User,
} from '@freedi/shared-types';
import { db } from '../db';
import { RATE_BUDGETS } from '../config/rateBudgets';
import { enforceCallableRateLimit } from '../utils/rateLimit';
import { isWorkspaceAdmin, loadMain, requireId, requireUid } from './classroomAccess';
import { ClassroomError, toHttpsError } from './classroomErrors';
import { teacherHomeTarget } from './classHome';
import { actorUserOf, gameRef, planRef, requireTeacherAccount } from './classPlanAccess';
import { assertNotBeingDeleted } from './deleteRemoved/lessonGate';
import { isLesson, lessonSnapshot } from './cloneLesson';
import { loadLessonChildren } from './gameWrites';
import { startLessonUnderHome } from './startLesson';
import { CLONE_UNDER_HOME } from './classroomFlags';
import type { StartLessonDeps } from './startLesson';

/**
 * `classCloneLesson` (admin of the source): a new lesson with the source's plan
 * (see @freedi/shared-types classGameSnapshot.ts for exactly what travels).
 * KEPT FOR OLD CLIENTS during the lesson-plan rollout (IA 9.2): re-implemented
 * as snapshot -> start. While CLONE_UNDER_HOME (classroomFlags.ts) is false the
 * copy is a TOP-LEVEL lesson exactly as before; once flipped, it goes under the
 * caller's teacher home `jcTeacher_{uid}`.
 * Remove it once no client calls it (delete the deployed function first).
 *
 * The caller must be an admin of the source (checked before any child is read).
 * `newMainId` comes from the client and makes a retry safe: the second call
 * finds the lesson and returns it.
 */

export { CLASS_CODE_MAX_ATTEMPTS as CLONE_CODE_MAX_ATTEMPTS } from './startLesson';
const MAX_TITLE_LENGTH = 200;

function optionalTitle(value: unknown): string | undefined {
	if (value === undefined || value === null) return undefined;
	if (typeof value !== 'string' || value.length > MAX_TITLE_LENGTH) {
		throw new ClassroomError('invalid-argument', 'title is not valid');
	}

	return value;
}

/** The copy keeps the source's plan / game link; an old lesson is its own plan and game (IA 11.11). */
function linkOf(source: Statement): ClassLessonLink {
	const link = source.statementSettings?.classLesson;

	return {
		planId: link?.planId ?? source.statementId,
		gameId: link?.gameId ?? source.statementId,
		classId: null,
		className: '',
	};
}

function actorOf(source: Statement, actor: User): User {
	if (actor.displayName) return actor;
	if (source.creator?.uid === actor.uid)
		return { ...actor, displayName: source.creator.displayName };

	return actor;
}

/** The plan and game the copy would name: refused while either is being deleted. */
function guardRefsOf(firestore: Firestore, source: Statement): DocumentReference[] {
	const link = source.statementSettings?.classLesson;
	if (!link?.planId) return [];

	return [
		planRef(firestore, link.planId),
		...(link.gameId ? [gameRef(firestore, link.planId, link.gameId)] : []),
	];
}

export interface CloneLessonDeps extends StartLessonDeps {
	/** Overrides CLONE_UNDER_HOME (tests). */
	underHome?: boolean;
}

export async function cloneLesson(
	firestore: Firestore,
	actor: User | string,
	req: ClassCloneLessonRequest,
	deps: CloneLessonDeps = {},
): Promise<ClassCloneLessonResponse> {
	const underHome = deps.underHome ?? CLONE_UNDER_HOME;
	const actorUser: User = typeof actor === 'string' ? { uid: actor, displayName: '' } : actor;
	// A clone takes a class code: an anonymous account must not mint them (class pentest M-2).
	requireTeacherAccount(actorUser);
	const sourceId = requireId(req?.sourceMainId, 'sourceMainId');
	const newMainId = requireId(req?.newMainId, 'newMainId');
	const title = optionalTitle(req?.title);
	if (sourceId === newMainId) {
		throw new ClassroomError('invalid-argument', 'newMainId must be a new id');
	}

	// Ownership first: nothing below the source is read for someone else.
	const source = await loadMain(firestore, sourceId);
	if (!(await isWorkspaceAdmin(firestore, sourceId, actorUser.uid, source))) {
		throw new ClassroomError('permission-denied', 'You can only copy your own lessons');
	}
	if (!isLesson(source)) throw new ClassroomError('failed-precondition', 'This is not a lesson');
	// A lesson being deleted for good is not copied (its plan and game are guarded below).
	assertNotBeingDeleted(source);

	const snapshot = lessonSnapshot(source, await loadLessonChildren(firestore, sourceId));
	const creator = actorOf(source, actorUser);
	const res = await startLessonUnderHome(
		firestore,
		{
			actor: creator,
			target: underHome ? teacherHomeTarget(creator) : null,
			newMainId,
			title: title?.trim() ? title : source.statement,
			snapshot,
			// A top-level copy stays an OLD lesson (no link), exactly as before; the
			// migration gives it a plan and a home later.
			classLesson: underHome ? linkOf(source) : undefined,
			guardRefs: guardRefsOf(firestore, source),
			sourceRef: firestore.collection(Collections.statements).doc(sourceId),
			sourceLesson: { id: sourceId, title: source.statement },
			isRetryOf: (found: Statement) =>
				found.creatorId === actorUser.uid && found.sourceLessonId === sourceId,
		},
		deps,
	);

	return {
		mainId: res.mainId,
		classCode: res.classCode,
		reused: res.reused,
		...(res.homeId ? { homeId: res.homeId } : {}),
	};
}

export const classCloneLesson = onCall(
	{ region: functionConfig.region },
	async (request: CallableRequest<ClassCloneLessonRequest>): Promise<ClassCloneLessonResponse> => {
		let uid: string | undefined;
		try {
			uid = requireUid(request);
			const actor = actorUserOf(request, uid);
			// Cheap refusals before the counters (class pentest M-2, H-3): endless clones
			// would each take one of the million class codes.
			requireTeacherAccount(actor);
			requireId(request.data?.sourceMainId, 'sourceMainId');
			requireId(request.data?.newMainId, 'newMainId');
			await enforceCallableRateLimit(request, RATE_BUDGETS.classCloneLesson, uid);

			return await cloneLesson(db, actor, request.data);
		} catch (error) {
			throw toHttpsError(error, {
				operation: 'classroom.classCloneLesson',
				userId: uid,
				statementId: request.data?.sourceMainId,
				metadata: { newMainId: request.data?.newMainId },
			});
		}
	},
);
