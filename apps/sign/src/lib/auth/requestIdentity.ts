/**
 * Who is making this request, as far as the server can prove it.
 *
 * Design: Sign renders its admin pages on the server, so a Bearer token alone
 * cannot work (a page load has no Authorization header). A signed Firebase
 * session cookie (`__session`, as in apps/chat/src/hooks.server.ts) is minted
 * from the client's ID token and verified here. Bearer ID tokens are accepted
 * too, for API calls that already send one.
 *
 * Two tiers, and the difference matters:
 * - Verified: proven by Firebase. The only identity allowed on admin,
 *   collaborator and settings paths, and the only uid checkAdminAccess may see.
 * - Participant: verified, or else the middleware's `_uid` cookie when it holds
 *   an `anon_...` id signed by this server (visitorCookie.ts). It can never be
 *   a real account's uid, and it only ever reaches low-privilege actions on
 *   public documents.
 */
import { NextRequest, NextResponse } from 'next/server';
import { Firestore } from 'firebase-admin/firestore';
import { Collections, OPEN_ACCESS_SCOPE } from '@freedi/shared-types';
import { verifyAuthHeader, verifySessionCookieValue, VerifiedUser } from '@/lib/firebase/admin';
import { checkAdminAccess, checkDocumentAccess } from '@/lib/utils/adminAccess';
import { getAnonymousDisplayName, SignUser } from '@/lib/utils/user';
import { SECURE_UID_COOKIE, SESSION_COOKIE } from './sessionCookies';
import { isSessionCookieRevoked } from './revokedSessions';
import { readVisitorCookie } from './visitorCookie';

const STATUS_UNAUTHORIZED = 401;
const STATUS_FORBIDDEN = 403;

export interface ParticipantIdentity {
  uid: string;
  email: string | null;
  /** From the verified token; null for a server-minted anonymous visitor. */
  displayName: string | null;
  isAnonymous: boolean;
  /** False only for a server-minted `anon_` visitor. */
  verified: boolean;
}

export interface VerifyOptions {
  /** Also check the session was not revoked or signed out (network calls; admin paths). */
  checkRevoked?: boolean;
}

/** One verification per request, however many helpers ask. */
const verifiedByRequest = {
  revocationChecked: new WeakMap<NextRequest, Promise<VerifiedUser | null>>(),
  localOnly: new WeakMap<NextRequest, Promise<VerifiedUser | null>>(),
};

async function verifyRequest(request: NextRequest, checkRevoked: boolean): Promise<VerifiedUser | null> {
  const bearerUser = await verifyAuthHeader(request.headers.get('authorization'), checkRevoked);
  if (bearerUser) return bearerUser;

  const sessionCookie = request.cookies.get(SESSION_COOKIE)?.value;
  const sessionUser = await verifySessionCookieValue(sessionCookie, checkRevoked);
  if (!sessionUser || !sessionCookie || !checkRevoked) return sessionUser;

  // Firebase only knows about revoked refresh tokens; a single signed-out cookie is ours.
  return (await isSessionCookieRevoked(sessionCookie)) ? null : sessionUser;
}

export function getVerifiedIdentity(
  request: NextRequest,
  { checkRevoked = false }: VerifyOptions = {}
): Promise<VerifiedUser | null> {
  const cache = checkRevoked ? verifiedByRequest.revocationChecked : verifiedByRequest.localOnly;
  let verified = cache.get(request);
  if (!verified) {
    verified = verifyRequest(request, checkRevoked);
    cache.set(request, verified);
  }

  return verified;
}

/**
 * For admin, collaborator and settings paths. Never returns an anonymous
 * cookie id: only a uid Firebase has proven.
 */
export async function getVerifiedUserId(request: NextRequest): Promise<string | null> {
  const identity = await getVerifiedIdentity(request, { checkRevoked: true });

  return identity?.uid ?? null;
}

export async function getVerifiedDisplayName(request: NextRequest): Promise<string | null> {
  const identity = await getVerifiedIdentity(request, { checkRevoked: true });

  return identity?.displayName ?? null;
}

/** For low-privilege participant actions on public documents. */
export async function getParticipantIdentity(request: NextRequest): Promise<ParticipantIdentity | null> {
  const verified = await getVerifiedIdentity(request);
  if (verified) return { ...verified, verified: true };

  const cookieId = await readVisitorCookie(request.cookies.get(SECURE_UID_COOKIE)?.value);
  if (!cookieId) return null;

  return { uid: cookieId, email: null, displayName: null, isAnonymous: true, verified: false };
}

export async function getParticipantId(request: NextRequest): Promise<string | null> {
  const identity = await getParticipantIdentity(request);

  return identity?.uid ?? null;
}

export async function getParticipantDisplayName(request: NextRequest): Promise<string | null> {
  const identity = await getParticipantIdentity(request);

  return identity?.displayName ?? null;
}

/** True unless Firebase proved a real (non-anonymous) account. */
export async function isAnonymousParticipant(request: NextRequest): Promise<boolean> {
  const identity = await getParticipantIdentity(request);

  return !identity || identity.isAnonymous;
}

/**
 * checkAdminAccess for a participant route: an unverified visitor is never an
 * admin, so their cookie id must not reach the check at all.
 */
export async function isVerifiedDocumentAdmin(
  db: Firestore,
  documentId: string,
  identity: ParticipantIdentity | null
): Promise<boolean> {
  if (!identity?.verified) return false;

  return (await checkAdminAccess(db, documentId, identity.uid)).isAdmin;
}

export interface DocumentVisibility {
  signSettings?: { isPublic?: boolean; isHidden?: boolean };
  creatorId?: string;
  /** `open`, or the id of the private space the document is in. */
  accessScope?: string;
  /** On another document for the same question: the first one, whose access it has. */
  researchFirstDocumentId?: string;
  researchIsDraft?: boolean;
}

/**
 * Only members may read. A document in a private space of the main app is
 * private too, unless its admin made it public here, in the settings of Sign.
 */
export function isPrivateDocument({ signSettings, accessScope }: DocumentVisibility): boolean {
  if (signSettings?.isPublic !== undefined) return !signSettings.isPublic;

  return accessScope !== undefined && accessScope !== OPEN_ACCESS_SCOPE;
}

/** For a real account on a private document: a member of it, or of the space it takes its access from. */
export async function isPrivateDocumentMember(
  db: Firestore,
  documentId: string,
  uid: string,
  { signSettings, accessScope }: DocumentVisibility
): Promise<boolean> {
  if (await checkDocumentAccess(db, documentId, uid)) return true;
  const isMadePrivateHere = signSettings?.isPublic === false;
  if (isMadePrivateHere || !accessScope || accessScope === documentId) return false;

  return checkDocumentAccess(db, accessScope, uid);
}

/**
 * The same access rule the document page enforces, for the APIs that return or
 * change the same content. Hidden: admins only. Private: real signed-in members.
 *
 * @param loaded - the document, when the route has already read it. Saves the
 *   read, so a public document costs no extra round trip.
 */
export async function canAccessDocument(
  db: Firestore,
  documentId: string,
  identity: ParticipantIdentity | null,
  loaded?: DocumentVisibility
): Promise<boolean> {
  let document = loaded;
  if (!document) {
    const snapshot = await db.collection(Collections.statements).doc(documentId).get();
    if (!snapshot.exists) return false;
    document = snapshot.data() as DocumentVisibility;
  }

  // A draft is its author's alone; a published sister opens to whoever opens the first.
  if (document.researchIsDraft === true) {
    return identity?.verified === true && !identity.isAnonymous && document.creatorId === identity.uid;
  }
  if (document.researchFirstDocumentId) return canAccessDocument(db, document.researchFirstDocumentId, identity);

  const settings = document.signSettings;
  if (settings?.isHidden === true) return isVerifiedDocumentAdmin(db, documentId, identity);
  if (!isPrivateDocument(document)) return true;
  if (!identity?.verified || identity.isAnonymous) return false;

  return isPrivateDocumentMember(db, documentId, identity.uid, document);
}

/** @returns A 401 or 403 response when the caller may not use this document, otherwise null. */
export async function denyWithoutDocumentAccess(
  db: Firestore,
  documentId: string,
  identity: ParticipantIdentity | null,
  loaded?: DocumentVisibility
): Promise<NextResponse | null> {
  if (await canAccessDocument(db, documentId, identity, loaded)) return null;

  return identity?.verified
    ? NextResponse.json({ error: 'You do not have access to this document' }, { status: STATUS_FORBIDDEN })
    : NextResponse.json({ error: 'Sign in to access this document' }, { status: STATUS_UNAUTHORIZED });
}

interface DocumentScoped {
  documentId?: string;
  topParentId?: string;
}

/**
 * Keep only the items whose document the caller may read.
 *
 * For list reads keyed by paragraph. A paragraph id does not identify its
 * document (older paragraphs are not even statements), but the items carry it,
 * so this needs no lookup before the query and none at all for an empty list.
 *
 * It checks every item rather than the first: `documentId` is chosen by whoever
 * wrote the item, so one forged item must not unlock its neighbours.
 */
export async function filterAccessibleItems<T extends DocumentScoped>(
  db: Firestore,
  items: T[],
  identity: ParticipantIdentity | null
): Promise<T[]> {
  const documentIdOf = (item: T): string | undefined => item.documentId || item.topParentId;
  const documentIds = Array.from(new Set(items.map(documentIdOf).filter((id): id is string => Boolean(id))));
  const allowedIds = new Set<string>();

  await Promise.all(
    documentIds.map(async (documentId) => {
      if (await canAccessDocument(db, documentId, identity)) allowedIds.add(documentId);
    })
  );

  return items.filter((item) => {
    const documentId = documentIdOf(item);

    return documentId !== undefined && allowedIds.has(documentId);
  });
}

/**
 * The caller's Authorization header for forwarding to a Cloud Function, only
 * when it holds a token for the already-verified user.
 */
export async function getForwardableAuthorization(
  request: NextRequest,
  userId: string
): Promise<string | null> {
  const authorization = request.headers.get('authorization');
  const tokenUser = await verifyAuthHeader(authorization);

  return tokenUser?.uid === userId ? authorization : null;
}

interface CookieReader {
  get: (name: string) => { value: string } | undefined;
}

export interface ServerSignUser extends SignUser {
  email: string | null;
  verified: boolean;
}

/** The caller of a server-rendered page. Same two tiers as the API helpers. */
export async function getServerUser(cookieStore: CookieReader): Promise<ServerSignUser | null> {
  const verified = await verifySessionCookieValue(cookieStore.get(SESSION_COOKIE)?.value, false);
  if (verified) {
    return {
      uid: verified.uid,
      displayName: verified.displayName ?? getAnonymousDisplayName(verified.uid),
      isAnonymous: verified.isAnonymous,
      email: verified.email,
      verified: true,
    };
  }

  const cookieId = await readVisitorCookie(cookieStore.get(SECURE_UID_COOKIE)?.value);
  if (!cookieId) return null;

  return {
    uid: cookieId,
    displayName: getAnonymousDisplayName(cookieId),
    isAnonymous: true,
    email: null,
    verified: false,
  };
}
