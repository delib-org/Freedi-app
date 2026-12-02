import type { User } from '@freedi/shared-types';

/**
 * A user as it may be written onto a Class statement or subscription.
 *
 * Statements and subscriptions of a lesson are readable beyond the teacher, so
 * the object carries only what the lesson needs to name its author: uid, display
 * name and anonymity. The email is personal and never needed; the photo URL is a
 * personal picture of the account (a Google profile photo) that no Class screen
 * shows, so it is written as null, exactly as `creatorOf` and the no-device
 * members already do. Nothing else of the account profile (language, colour,
 * role, agreement) travels either. Class pentest H-1.
 */
export function publicUser(user: User): User {
	return {
		uid: user.uid,
		displayName: user.displayName ?? '',
		photoURL: null,
		isAnonymous: user.isAnonymous ?? false,
	};
}
