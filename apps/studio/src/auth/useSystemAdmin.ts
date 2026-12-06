import { useEffect, useState } from 'react';
import { doc, onSnapshot } from 'firebase/firestore';
import { Collections, type User } from '@freedi/shared-types';
import { db } from '@/firebase';
import { logError } from '@/utils/logError';

/**
 * Live `systemAdmin === true` flag from the caller's `usersV2/{uid}` document.
 * System admins see every organization and can create new ones.
 */
export function useSystemAdmin(uid: string | null | undefined): boolean {
	return useSystemAdminStatus(uid).isSystemAdmin;
}

export interface SystemAdminStatus {
	isSystemAdmin: boolean;
	/** False until the user document has answered once (an answer of "no" counts). */
	resolved: boolean;
}

/** `useSystemAdmin` plus whether the answer is in, for the screens that decide on it. */
export function useSystemAdminStatus(uid: string | null | undefined): SystemAdminStatus {
	const [isSystemAdmin, setIsSystemAdmin] = useState(false);
	const [resolvedFor, setResolvedFor] = useState<string | null>(null);

	useEffect(() => {
		if (!uid) {
			setIsSystemAdmin(false);
			setResolvedFor(null);

			return;
		}

		const unsubscribe = onSnapshot(
			doc(db, Collections.users, uid),
			(snap) => {
				const data = snap.exists() ? (snap.data() as Partial<User>) : undefined;
				setIsSystemAdmin(data?.systemAdmin === true);
				setResolvedFor(uid);
			},
			(error) => {
				logError(error, { operation: 'auth.useSystemAdmin', userId: uid });
				setIsSystemAdmin(false);
				setResolvedFor(uid);
			},
		);

		return () => unsubscribe();
	}, [uid]);

	return { isSystemAdmin, resolved: !uid || resolvedFor === uid };
}
