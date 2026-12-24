/**
 * Teachers are named by their sign-in account, never by an email stored in an
 * agora document. Both lookups here go through `usersV2` server-side: the
 * client sends an email and gets a uid back, or sends a uid and gets a name
 * it may print — the email itself never leaves this module.
 */

import { getAuth } from 'firebase-admin/auth';
import { HttpsError } from 'firebase-functions/v2/https';
import { db } from '../db';
import { Collections } from '@freedi/shared-types';

const GOOGLE_PROVIDER = 'google.com';
const USER_NOT_FOUND = 'auth/user-not-found';

/**
 * The account that signed in with Google under this email. Only some apps (the
 * main app, not Class) write a `usersV2` profile, so a teacher who only ever
 * opened Class is found here. Verified Google addresses only: anyone can type
 * any address into an unverified account.
 */
async function findGoogleUidByEmail(email: string): Promise<string | null> {
	try {
		const account = await getAuth().getUserByEmail(email);
		const isGoogle = account.providerData.some(({ providerId }) => providerId === GOOGLE_PROVIDER);

		return account.emailVerified && isGoogle && !account.disabled ? account.uid : null;
	} catch (error) {
		if ((error as { code?: unknown }).code === USER_NOT_FOUND) return null;
		throw error;
	}
}

/** The uid of the account with this (already normalized) email, or null when none has it */
export async function findUidByEmail(email: string): Promise<string | null> {
	if (!email) return null;
	const snap = await db.collection(Collections.users).where('email', '==', email).limit(1).get();

	return snap.empty ? findGoogleUidByEmail(email) : snap.docs[0].id;
}

/** Resolve a teacher's sign-in email to a uid, or refuse loudly. */
export async function resolveTeacherUid(teacherEmail: string): Promise<string> {
	const email = teacherEmail.trim().toLowerCase();
	if (!email) {
		throw new HttpsError('invalid-argument', 'teacherEmail is required');
	}
	const uid = await findUidByEmail(email);
	if (!uid) {
		throw new HttpsError(
			'not-found',
			'No account with that email — the teacher must sign in to WizCol Class with Google once first',
		);
	}

	return uid;
}

/**
 * A name a co-teacher may see: the display name, else the masked mailbox
 * ("t…r@school.org"), else the first characters of the uid. Pure so it can be
 * tested; `teacherDisplayNames` feeds it.
 */
export function displayNameOf(
	uid: string,
	user: { displayName?: unknown; email?: unknown } | undefined,
): string {
	const displayName = typeof user?.displayName === 'string' ? user.displayName.trim() : '';
	if (displayName) return displayName;
	const email = typeof user?.email === 'string' ? user.email.trim() : '';
	const at = email.indexOf('@');
	if (at > 0) {
		const box = email.slice(0, at);
		const masked = box.length <= 2 ? `${box[0]}…` : `${box[0]}…${box[box.length - 1]}`;

		return `${masked}${email.slice(at)}`;
	}

	return uid.slice(0, 6);
}

type NameSource = { displayName?: unknown; email?: unknown };

/** Max uids per `getAuth().getUsers` call (Admin SDK limit). */
const AUTH_LOOKUP_BATCH = 100;

function hasText(value: unknown): boolean {
	return typeof value === 'string' && value.trim().length > 0;
}

/**
 * The profile wins; the sign-in account fills what it lacks. Class never writes a
 * `usersV2` profile, so a teacher who only uses Class is named by their Google
 * account rather than by a fragment of their uid.
 */
export function mergeNameSources(
	profile: NameSource | undefined,
	account: NameSource | undefined,
): NameSource {
	return {
		displayName: hasText(profile?.displayName) ? profile?.displayName : account?.displayName,
		email: hasText(profile?.email) ? profile?.email : account?.email,
	};
}

/** Sign-in accounts for the given uids, keyed by uid (absent accounts are left out). */
async function authAccounts(uids: readonly string[]): Promise<Map<string, NameSource>> {
	const accounts = new Map<string, NameSource>();
	for (let start = 0; start < uids.length; start += AUTH_LOOKUP_BATCH) {
		const batch = uids.slice(start, start + AUTH_LOOKUP_BATCH).map((uid) => ({ uid }));
		const result = await getAuth().getUsers(batch);
		for (const account of result.users) {
			accounts.set(account.uid, { displayName: account.displayName, email: account.email });
		}
	}

	return accounts;
}

/** Display names for a list of teacher uids, in the same order. */
export async function teacherDisplayNames(
	uids: readonly string[],
): Promise<Array<{ uid: string; name: string }>> {
	const snaps = await Promise.all(
		uids.map((uid) => db.collection(Collections.users).doc(uid).get()),
	);
	const profiles = snaps.map((snap) => snap.data() as NameSource | undefined);
	const missing = uids.filter((_, index) => !hasText(profiles[index]?.displayName));
	const accounts = missing.length > 0 ? await authAccounts([...new Set(missing)]) : new Map();

	return uids.map((uid, index) => ({
		uid,
		name: displayNameOf(uid, mergeNameSources(profiles[index], accounts.get(uid))),
	}));
}
