/**
 * Who may read and write in Research Mode. Off, unknown and hidden all answer
 * 404, before anything about the caller is checked.
 */
import { NextRequest, NextResponse } from 'next/server';
import type { Firestore } from 'firebase-admin/firestore';
import {
  AdminPermissionLevel,
  Collections,
  findResearchPlace,
  isResearchArgument,
  ResearchPlace,
  Statement,
} from '@freedi/shared-types';
import { isUserBlocked } from '@/lib/admin/blocklist';
import { FROZEN_DOCUMENT_ERROR, isDocumentFrozen, OUTSIDE_REPLACEMENT_ERROR } from '@/lib/admin/documentStatus';
import {
  denyWithoutDocumentAccess,
  getParticipantIdentity,
  ParticipantIdentity,
} from '@/lib/auth/requestIdentity';
import { getFirestoreAdmin } from '@/lib/firebase/admin';
import { checkAdminAccess, checkPermission } from '@/lib/utils/adminAccess';
import { logError } from '@/lib/utils/errorHandling';

export const STATUS = {
  BAD_REQUEST: 400,
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  SERVER_ERROR: 500,
} as const;

export interface ResearchReader {
  db: Firestore;
  place: ResearchPlace;
  identity: ParticipantIdentity | null;
}

export interface ResearchWriter extends ResearchReader {
  identity: ParticipantIdentity;
  isAdmin: boolean;
}

const REPLACED = 'This wording was replaced';

export function refuse(status: number, error: string): NextResponse {
  return NextResponse.json({ error }, { status });
}

export function findPlace(db: Firestore, statementId: string): Promise<ResearchPlace | null> {
  return findResearchPlace(
    async (id) =>
      (await db.collection(Collections.statements).doc(id).get()).data() as Statement | undefined,
    statementId
  );
}

/** An argument under a deleted one has no weight, but an admin must still reach it to delete it. */
function findPlaceUnderDeleted(db: Firestore, argumentId: string): Promise<ResearchPlace | null> {
  return findResearchPlace(async (id) => {
    const statement = (await db.collection(Collections.statements).doc(id).get()).data() as Statement | undefined;

    return statement && id !== argumentId && isResearchArgument(statement) ? { ...statement, hide: false } : statement;
  }, argumentId);
}

/** In Research Mode a text changes only by a confirmed replacement. */
export async function denyOutsideReplacement(db: Firestore, paragraphId: string): Promise<NextResponse | null> {
  return (await findPlace(db, paragraphId))
    ? refuse(STATUS.CONFLICT, OUTSIDE_REPLACEMENT_ERROR)
    : null;
}

/** Writers are researchers: a real account, so nobody can vote twice. */
export async function denyResearchWrite(
  db: Firestore,
  documentId: string,
  identity: ParticipantIdentity | null
): Promise<NextResponse | null> {
  if (!identity?.verified || identity.isAnonymous) {
    return refuse(STATUS.UNAUTHORIZED, 'Sign in with Google to interact');
  }
  // Another document for the same question is closed to whom the first one is
  const document = (await db.collection(Collections.statements).doc(documentId).get()).data() as Statement | undefined;
  const rootId = document?.researchFirstDocumentId;
  if (rootId && (await isUserBlocked(db, rootId, identity.uid))) {
    return refuse(STATUS.FORBIDDEN, 'You are not permitted to contribute to this document');
  }
  if (rootId && (await isDocumentFrozen(db, rootId))) return refuse(STATUS.FORBIDDEN, FROZEN_DOCUMENT_ERROR);
  if (await isUserBlocked(db, documentId, identity.uid)) {
    return refuse(STATUS.FORBIDDEN, 'You are not permitted to contribute to this document');
  }
  if (await isDocumentFrozen(db, documentId)) return refuse(STATUS.FORBIDDEN, FROZEN_DOCUMENT_ERROR);
  if ((await checkAdminAccess(db, documentId, identity.uid)).isViewer) {
    return refuse(STATUS.FORBIDDEN, 'You can read this document but not change it');
  }

  return null;
}

/**
 * For Sign's older routes: the checks of Research Mode when the statement is in
 * it, and nothing (null place, null denied) when it is not.
 */
export async function guardResearchWrite(
  request: NextRequest,
  db: Firestore,
  statementId: string
): Promise<{ place: ResearchPlace | null; denied: NextResponse | null }> {
  const place = await findPlace(db, statementId);
  if (!place) return { place, denied: null };

  const identity = await getParticipantIdentity(request);
  const isClosed = place.isEarlier && place.wording.statementId !== place.paragraph.statementId;
  const denied =
    (await denyWithoutDocumentAccess(db, place.documentId, identity)) ??
    (await denyResearchWrite(db, place.documentId, identity)) ??
    (isClosed ? refuse(STATUS.CONFLICT, REPLACED) : null);

  return { place, denied };
}

/**
 * For admin routes, which check rights on a document the caller names: refuses
 * an argument (it has its own routes) and a wording of another document.
 */
export async function denyForeignResearchTarget(
  db: Firestore,
  statementId: string,
  documentId: string
): Promise<NextResponse | null> {
  const statement = (await db.collection(Collections.statements).doc(statementId).get()).data();
  const place = statement?.researchValidity ? null : await findPlace(db, statementId);
  const isForeign = place !== null && place.documentId !== documentId;

  return statement?.researchValidity || isForeign ? refuse(STATUS.NOT_FOUND, 'Not found') : null;
}

export async function openForReading(
  request: NextRequest,
  statementId: string,
  underDeleted = false
): Promise<ResearchReader | NextResponse> {
  const db = getFirestoreAdmin();
  const place = await (underDeleted ? findPlaceUnderDeleted : findPlace)(db, statementId);
  if (!place) return refuse(STATUS.NOT_FOUND, 'Not found');

  const identity = await getParticipantIdentity(request);
  const denied = await denyWithoutDocumentAccess(db, place.documentId, identity);

  return denied ?? { db, place, identity };
}

export async function openForWriting(
  request: NextRequest,
  statementId: string,
  underDeleted = false
): Promise<ResearchWriter | NextResponse> {
  const reader = await openForReading(request, statementId, underDeleted);
  if (reader instanceof NextResponse) return reader;
  if (reader.place.isEarlier && !underDeleted) return refuse(STATUS.CONFLICT, REPLACED);

  const { db, place, identity } = reader;
  const denied = await denyResearchWrite(db, place.documentId, identity);
  if (denied || !identity) return denied ?? refuse(STATUS.UNAUTHORIZED, 'Sign in with Google to interact');

  const access = await checkAdminAccess(db, place.documentId, identity.uid);
  return {
    db,
    place,
    identity,
    isAdmin: checkPermission(access.permissionLevel, AdminPermissionLevel.admin),
  };
}

/** For the paragraph itself, whichever of its wordings is current: admins only. */
export async function openForReplacement(
  request: NextRequest,
  paragraphId: string
): Promise<ResearchWriter | NextResponse> {
  const writer = await openForWriting(request, paragraphId, true);
  if (writer instanceof NextResponse) return writer;
  if (writer.place.paragraph.statementId !== paragraphId) return refuse(STATUS.NOT_FOUND, 'Not found');

  return writer.isAdmin ? writer : refuse(STATUS.FORBIDDEN, 'Only an admin can confirm a replacement');
}

/** A rule broken inside a transaction, carried out of it as a response. */
export class Refusal extends Error {
  constructor(
    readonly status: number,
    message: string
  ) {
    super(message);
  }
}

export async function respond(
  operation: string,
  handle: () => Promise<NextResponse>
): Promise<NextResponse> {
  try {
    return await handle();
  } catch (error) {
    if (error instanceof Refusal) return refuse(error.status, error.message);
    logError(error, { operation });

    return refuse(STATUS.SERVER_ERROR, 'Internal server error');
  }
}
