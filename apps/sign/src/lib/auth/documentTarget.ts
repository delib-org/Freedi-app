/** Refusals for routes that change one thing inside a document the caller names. */
import { NextRequest, NextResponse } from 'next/server';
import type { Firestore } from 'firebase-admin/firestore';
import { Collections, Role } from '@freedi/shared-types';
import { checkAdminAccess } from '@/lib/utils/adminAccess';
import { isInDocument } from '@/lib/utils/documentTree';
import { isAnonymousParticipant } from './requestIdentity';

const STATUS_FORBIDDEN = 403;
const STATUS_NOT_FOUND = 404;
const SPACE_ADMIN_ROLES: readonly string[] = [Role.admin, Role.creator];

/** One answer for "elsewhere" and "does not exist", so ids cannot be probed. */
export async function denyOutsideDocument(
  db: Firestore,
  statementId: string,
  documentId: string
): Promise<NextResponse | null> {
  return (await isInDocument(db, statementId, documentId))
    ? null
    : NextResponse.json({ error: 'Not found' }, { status: STATUS_NOT_FOUND });
}

/** For participants, who may also comment on the document as a whole. */
export async function denyOutsideOrWholeDocument(
  db: Firestore,
  statementId: string,
  documentId: string
): Promise<NextResponse | null> {
  return statementId === documentId ? null : denyOutsideDocument(db, statementId, documentId);
}

/** The document's "require Google login" setting, which the browser alone cannot enforce. */
export async function denyWithoutRequiredLogin(
  request: NextRequest,
  db: Firestore,
  documentId: string,
  action: string
): Promise<NextResponse | null> {
  const document = (await db.collection(Collections.statements).doc(documentId).get()).data();
  if (document?.signSettings?.requireGoogleLogin !== true) return null;
  if (!(await isAnonymousParticipant(request))) return null;

  return NextResponse.json(
    { error: 'Google sign-in required', message: `You must sign in with Google to ${action} on this document.` },
    { status: STATUS_FORBIDDEN }
  );
}

/**
 * Demographic answers given to a whole space (scope `group`) belong to whoever
 * runs that space. Owning one document inside it is not enough to read them.
 */
export async function mayReadSpaceAnswers(
  db: Firestore,
  documentId: string,
  spaceId: string,
  userId: string | undefined
): Promise<boolean> {
  if (spaceId === documentId) return true;
  if (!userId) return false;
  if ((await checkAdminAccess(db, spaceId, userId)).isAdmin) return true;
  const subscription = await db.collection(Collections.statementsSubscribe).doc(`${userId}--${spaceId}`).get();

  return subscription.exists && SPACE_ADMIN_ROLES.includes(subscription.data()?.role);
}
