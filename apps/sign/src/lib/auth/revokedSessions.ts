/**
 * Signed-out session cookies.
 *
 * A Firebase session cookie stays valid until it expires (up to 14 days), and
 * clearing it in the browser does nothing to a copy taken earlier. Revoking the
 * user's refresh tokens would end it, but it would also sign them out of every
 * Freedi app on every device, since they share one Firebase project. So sign-out
 * records this one cookie here instead, and the revocation-checked paths
 * (session status, admin, collaborator and settings) refuse it.
 *
 * Only a SHA-256 hash of the cookie is stored, never the cookie itself.
 * `deleteAt` is a Firestore Timestamp because TTL policies only read that type:
 * a TTL policy on it removes each entry once the cookie would have expired anyway.
 */
import { createHash } from 'crypto';
import { Timestamp } from 'firebase-admin/firestore';
import { getAuthAdmin, getFirestoreAdmin } from '@/lib/firebase/admin';
import { logError } from '@/lib/utils/errorHandling';

export const REVOKED_SESSIONS_COLLECTION = 'signRevokedSessions';

const MS_PER_SECOND = 1000;

export interface RevokedSession {
  uid: string;
  revokedAt: number;
  /** When the cookie would have expired, in milliseconds. */
  expiresAt: number;
  /** Same moment as expiresAt, as a Timestamp for the TTL policy. */
  deleteAt: Timestamp;
}

export function hashSessionCookie(sessionCookie: string): string {
  return createHash('sha256').update(sessionCookie).digest('hex');
}

/**
 * Record a session cookie as signed out. A cookie that no longer verifies
 * (expired, malformed, already revoked) needs no entry and is skipped.
 */
export async function revokeSessionCookie(sessionCookie: string | undefined): Promise<void> {
  if (!sessionCookie) return;

  let uid: string | undefined;
  try {
    const decoded = await getAuthAdmin().verifySessionCookie(sessionCookie, false);
    uid = decoded.uid;
    const expiresAt = decoded.exp * MS_PER_SECOND;
    const entry: RevokedSession = {
      uid,
      revokedAt: Date.now(),
      expiresAt,
      deleteAt: Timestamp.fromMillis(expiresAt),
    };

    await getFirestoreAdmin()
      .collection(REVOKED_SESSIONS_COLLECTION)
      .doc(hashSessionCookie(sessionCookie))
      .set(entry);
  } catch (error) {
    const code = (error as { code?: string } | undefined)?.code;
    if (!uid && code?.startsWith('auth/')) return;

    logError(error, { operation: 'auth.revokeSessionCookie', userId: uid });
  }
}

/**
 * True when this cookie was signed out. Fails closed: if the lookup itself
 * fails, the cookie is treated as revoked, since callers are privileged paths.
 */
export async function isSessionCookieRevoked(sessionCookie: string): Promise<boolean> {
  try {
    const snapshot = await getFirestoreAdmin()
      .collection(REVOKED_SESSIONS_COLLECTION)
      .doc(hashSessionCookie(sessionCookie))
      .get();

    return snapshot.exists;
  } catch (error) {
    logError(error, { operation: 'auth.isSessionCookieRevoked' });

    return true;
  }
}
