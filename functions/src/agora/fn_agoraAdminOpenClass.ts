import { onCall, HttpsError, CallableRequest } from 'firebase-functions/v2/https';
import { db } from '../db';
import {
	Collections,
	functionConfig,
	AgoraClass,
	OpenClassRequest,
	OpenClassResponse,
} from '@freedi/shared-types';
import { logError } from '../utils/errorHandling';
import { isSystemAdmin } from '../utils/httpAuth';
import {
	addClassTeacher,
	archiveClass,
	canRemoveTeacher,
	cleanClassName,
	cleanGradeLevel,
	openClass,
	removeClassTeacher,
	restoreClass,
} from './classes';
import { findUidByEmail, resolveTeacherUid } from './teacherLookup';

/**
 * Sys-admin class management: open a class under a school, assign or remove
 * its teachers, join or leave it as a teacher, rename, archive, restore. Clients cannot write `agoraClasses` (rules)
 * — this callable is the only door.
 */
export const agoraAdminOpenClass = onCall(
	{ region: functionConfig.region },
	async (request: CallableRequest<OpenClassRequest>): Promise<OpenClassResponse> => {
		const uid = request.auth?.uid;
		if (!uid) {
			throw new HttpsError('unauthenticated', 'User must be authenticated');
		}
		if (!(await isSystemAdmin(uid))) {
			throw new HttpsError('permission-denied', 'System admin required');
		}

		const { action, schoolId, classId, name, gradeLevel, teacherEmail, teachMyself } =
			request.data ?? {};

		try {
			if (action === 'create') {
				if (!schoolId || typeof schoolId !== 'string') {
					throw new HttpsError('invalid-argument', 'schoolId is required');
				}
				const trimmed = cleanClassName(name, 'class');
				// An assigned teacher at creation is optional — a class can be opened
				// first and staffed later. An email nobody signed in with never blocks
				// the class: it opens with the admin as its teacher (Tal, 2026-12-16).
				const email = teacherEmail?.trim().toLowerCase() ?? '';
				const teacherUid = email ? await findUidByEmail(email) : null;
				const teacherNotFound = email !== '' && !teacherUid;
				const teacherIds = new Set<string>(teacherUid ? [teacherUid] : []);
				if (teachMyself === true || teacherNotFound) teacherIds.add(uid);
				const agoraClass = await openClass({
					schoolId,
					name: trimmed,
					...(cleanGradeLevel(gradeLevel) ? { gradeLevel: cleanGradeLevel(gradeLevel) } : {}),
					createdBy: uid,
					teacherIds: [...teacherIds],
				});

				return {
					classId: agoraClass.classId,
					classCode: agoraClass.classCode,
					...(teacherUid ? { teacherUid } : {}),
					...(teacherNotFound ? { teacherNotFound } : {}),
					adminTeaches: teacherIds.has(uid),
				};
			}

			if (!classId || typeof classId !== 'string') {
				throw new HttpsError('invalid-argument', 'classId is required');
			}
			const classRef = db.collection(Collections.agoraClasses).doc(classId);
			const classSnap = await classRef.get();
			const agoraClass = classSnap.data() as AgoraClass | undefined;
			if (!agoraClass) {
				throw new HttpsError('not-found', 'Class not found');
			}

			switch (action) {
				case 'assignTeacher': {
					const teacherUid = await resolveTeacherUid(teacherEmail ?? '');
					await addClassTeacher(classId, teacherUid);

					return { classId, teacherUid };
				}
				case 'removeTeacher': {
					const teacherUid = await resolveTeacherUid(teacherEmail ?? '');
					await removeClassTeacher(classId, teacherUid);

					return { classId, teacherUid };
				}
				case 'teach': {
					if (agoraClass.status !== 'active') {
						throw new HttpsError('failed-precondition', 'This class is archived');
					}
					await addClassTeacher(classId, uid);

					return { classId, teacherUid: uid };
				}
				case 'stopTeaching': {
					if (!canRemoveTeacher(agoraClass.teacherIds, uid)) {
						throw new HttpsError(
							'failed-precondition',
							'A class keeps at least one teacher — add another before leaving',
						);
					}
					await removeClassTeacher(classId, uid);

					return { classId, teacherUid: uid };
				}
				case 'rename': {
					const trimmed = cleanClassName(name, 'class');
					await classRef.update({
						name: trimmed,
						...(gradeLevel !== undefined ? { gradeLevel: cleanGradeLevel(gradeLevel) ?? '' } : {}),
						lastUpdate: Date.now(),
					});

					return { classId };
				}
				case 'archive': {
					await archiveClass(agoraClass);

					return { classId };
				}
				case 'restore': {
					await restoreClass(agoraClass);

					return { classId };
				}
				default:
					throw new HttpsError('invalid-argument', 'Unknown action');
			}
		} catch (error) {
			if (error instanceof HttpsError) throw error;
			logError(error, {
				operation: 'agora.adminOpenClass',
				userId: uid,
				metadata: { action, schoolId, classId },
			});
			throw new HttpsError('internal', 'Failed to manage class');
		}
	},
);
