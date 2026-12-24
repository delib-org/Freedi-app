import { Collections } from '@freedi/shared-types';
import type { TeacherClassRequest, TeacherClassResponse } from '@freedi/shared-types';
import { collection, db, functions, getDocs, httpsCallable, query, where } from './firebase';

/**
 * The teacher's classes: Studio's `agoraClasses` where `teacherMap.<uid> == true`
 * (docs/ia/join-class-lesson-plan.md 5). The rules let a teacher read exactly
 * those, and only prove it from this equality constraint, so the query must be
 * written this way. Archived classes are not offered when a game starts (decision 9).
 *
 * A teacher attached to a school also opens, renames, archives and restores her classes here
 * (docs/ia/join-class-teacher-home.md 16), through the callable `agoraTeacherClass`: clients
 * cannot write `agoraClasses`.
 */

export interface TeacherClass {
	classId: string;
	name: string;
}

/** A class as the class desk needs it: its school, and whether it is in the archive. */
export interface SchoolClass extends TeacherClass {
	schoolId: string;
	archived: boolean;
}

export interface TeacherSchool {
	schoolId: string;
	name: string;
}

interface ClassDoc {
	name?: unknown;
	status?: unknown;
	schoolId?: unknown;
}

/** Every class of this teacher, archived ones included, by name. Throws when the read fails. */
export async function loadSchoolClasses(uid: string): Promise<SchoolClass[]> {
	const snap = await getDocs(
		query(collection(db, Collections.agoraClasses), where(`teacherMap.${uid}`, '==', true)),
	);

	return snap.docs
		.map((d) => ({ id: d.id, data: d.data() as ClassDoc }))
		.filter(({ data }) => typeof data.name === 'string')
		.map(
			({ id, data }): SchoolClass => ({
				classId: id,
				name: String(data.name),
				schoolId: typeof data.schoolId === 'string' ? data.schoolId : '',
				archived: data.status === 'archived',
			}),
		)
		.sort((a, b) => a.name.localeCompare(b.name));
}

/** The classes a game can start with: the active ones. */
export function activeClassesOf(classes: readonly SchoolClass[]): TeacherClass[] {
	return classes.filter((c) => !c.archived).map(({ classId, name }) => ({ classId, name }));
}

/** Active classes of this teacher by name. Throws when the read fails (the form shows "try again"). */
export async function loadTeacherClasses(uid: string): Promise<TeacherClass[]> {
	return activeClassesOf(await loadSchoolClasses(uid));
}

/** The active schools this teacher is attached to: where she may open a class. Throws when the read fails. */
export async function loadTeacherSchools(uid: string): Promise<TeacherSchool[]> {
	const snap = await getDocs(
		query(collection(db, Collections.agoraSchools), where(`teacherMap.${uid}`, '==', true)),
	);

	return snap.docs
		.map((d) => ({ id: d.id, data: d.data() as { name?: unknown; status?: unknown } }))
		.filter(({ data }) => data.status === 'active')
		.map(({ id, data }) => ({ schoolId: id, name: typeof data.name === 'string' ? data.name : '' }))
		.sort((a, b) => a.name.localeCompare(b.name));
}

async function callClass(request: TeacherClassRequest): Promise<TeacherClassResponse> {
	const run = httpsCallable<TeacherClassRequest, TeacherClassResponse>(
		functions,
		'agoraTeacherClass',
	);

	return (await run(request)).data;
}

/** Opens a class in the school; the school must be named when the teacher has more than one. */
export async function createSchoolClass(name: string, schoolId?: string): Promise<string> {
	const response = await callClass({ action: 'create', name, ...(schoolId ? { schoolId } : {}) });

	return response.classId;
}

export async function renameSchoolClass(classId: string, name: string): Promise<void> {
	await callClass({ action: 'rename', classId, name });
}

/** Archive (true) or restore (false): the class leaves or returns to the lists; its games stay. */
export async function setSchoolClassArchived(classId: string, archived: boolean): Promise<void> {
	await callClass({ action: archived ? 'archive' : 'restore', classId });
}
