import { collection, doc, orderBy, query, where } from 'firebase/firestore';
import {
	Collections,
	type AgoraClass,
	type AgoraSchool,
	type AgoraTeacherInvite,
} from '@freedi/shared-types';
import { db } from '@/firebase';
import { useCollection, useDoc, type SnapshotState } from './hooks';

/**
 * Sys-admin reads over the schools and their classes. Direct Firestore
 * subscriptions, exactly as AdminOrgs reads organizations: the rules grant
 * every one of these to `usersV2.{uid}.systemAdmin`, and onSnapshot keeps the
 * screens live for free.
 *
 * Guarded queries: pass `enabled=false` until the admin flag has arrived, so
 * a non-admin (or a not-yet-loaded admin) never fires a denied listen.
 */

export function useAgoraSchools(enabled: boolean): SnapshotState<AgoraSchool[]> {
	return useCollection<AgoraSchool>(
		enabled ? query(collection(db, Collections.agoraSchools), orderBy('name')) : null,
		'agoraSchools:all',
	);
}

export function useAgoraSchool(
	schoolId: string | undefined,
	enabled: boolean,
): SnapshotState<AgoraSchool | null> {
	return useDoc<AgoraSchool>(
		enabled && schoolId ? doc(db, Collections.agoraSchools, schoolId) : null,
		`agoraSchool:${schoolId ?? 'none'}`,
	);
}

/**
 * A school's teacher invites (pending and accepted). Rules: sys-admins only —
 * they carry the invited email. Equality-only query, no composite index; the
 * panel keeps the pending ones.
 */
export function useAgoraTeacherInvites(
	schoolId: string | undefined,
	enabled: boolean,
): SnapshotState<AgoraTeacherInvite[]> {
	return useCollection<AgoraTeacherInvite>(
		enabled && schoolId
			? query(collection(db, Collections.agoraTeacherInvites), where('schoolId', '==', schoolId))
			: null,
		`agoraTeacherInvites:${schoolId ?? 'none'}`,
	);
}

export function useAgoraClasses(
	schoolId: string | undefined,
	enabled: boolean,
): SnapshotState<AgoraClass[]> {
	return useCollection<AgoraClass>(
		enabled && schoolId
			? query(collection(db, Collections.agoraClasses), where('schoolId', '==', schoolId))
			: null,
		`agoraClasses:${schoolId ?? 'none'}`,
	);
}
