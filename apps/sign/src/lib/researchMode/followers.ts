/** Who gets email about a Research Mode document, and how often. */
import { randomBytes } from 'node:crypto';
import type { Firestore } from 'firebase-admin/firestore';
import {
  Collections,
  NotificationFrequency,
  NotificationSettings,
  ResearchFollower,
  researchFollowerId,
  SourceApp,
  Statement,
} from '@freedi/shared-types';
import { isUserBlocked } from '@/lib/admin/blocklist';
import { canAccessDocument, DocumentVisibility, ParticipantIdentity } from '@/lib/auth/requestIdentity';
import { logError } from '@/lib/utils/errorHandling';
import { checkAdminAccess, getDocumentCollaborators } from '@/lib/utils/adminAccess';

const TOKEN_BYTES = 24;

export const FOLLOWING_CHOICES = [
  NotificationFrequency.INSTANT,
  NotificationFrequency.DAILY,
  NotificationFrequency.NONE,
] as const;

export type Following = (typeof FOLLOWING_CHOICES)[number];

export function isFollowing(value: unknown): value is Following {
  return FOLLOWING_CHOICES.some((choice) => choice === value);
}

function followerRef(db: Firestore, documentId: string, userId: string) {
  return db.collection(Collections.researchFollowers).doc(researchFollowerId(documentId, userId));
}

/** People invited to the document follow it from the start; others choose to. */
export async function readFollowing(
  db: Firestore,
  documentId: string,
  identity: ParticipantIdentity | null
): Promise<Following | null> {
  if (!identity?.verified || identity.isAnonymous) return null;
  const [stored, access] = await Promise.all([
    followerRef(db, documentId, identity.uid).get(),
    checkAdminAccess(db, documentId, identity.uid),
  ]);
  const frequency: unknown = stored.data()?.frequency;
  if (isFollowing(frequency)) return frequency;

  return access.isAdmin ? NotificationFrequency.DAILY : NotificationFrequency.NONE;
}

/** Stores a choice; without one, what an invited person has from the start. */
export async function saveFollowing(
  db: Firestore,
  documentId: string,
  userId: string,
  choice?: { frequency: Following; language?: string }
): Promise<ResearchFollower> {
  const ref = followerRef(db, documentId, userId);

  return db.runTransaction(async (transaction) => {
    const stored = (await transaction.get(ref)).data() as ResearchFollower | undefined;
    if (stored && !choice) return stored;
    const language = choice?.language ?? stored?.language;
    const follower: ResearchFollower = {
      documentId,
      userId,
      frequency: choice?.frequency ?? NotificationFrequency.DAILY,
      unsubscribeToken: stored?.unsubscribeToken ?? randomBytes(TOKEN_BYTES).toString('base64url'),
      updatedAt: Date.now(),
      ...(!choice && { isAutomatic: true }),
      ...(language && { language }),
    };
    transaction.set(ref, follower);

    return follower;
  });
}

/** Their own choices over all of Freedi come first. */
function allowsEmail(settings: NotificationSettings | undefined): boolean {
  const sign = settings?.perApp?.[SourceApp.SIGN];

  return settings?.muted !== true && sign?.muted !== true && sign?.channels?.email !== false;
}

/** Everyone to write to now, except whoever caused it. */
export async function readFollowers(
  db: Firestore,
  document: Statement,
  documentId: string,
  actorId: string
): Promise<ResearchFollower[]> {
  const [chosen, collaborators] = await Promise.all([
    db.collection(Collections.researchFollowers).where('documentId', '==', documentId).get(),
    getDocumentCollaborators(db, documentId),
  ]);
  const followers = new Map(
    chosen.docs.map((doc) => doc.data() as ResearchFollower).map((follower) => [follower.userId, follower])
  );
  const invited = new Set([document.creatorId, document.creator?.uid, ...collaborators.map(({ userId }) => userId)]);
  const chosenIds = Array.from(followers.values()).filter(({ isAutomatic }) => !isAutomatic).map(({ userId }) => userId);
  const userIds = Array.from(new Set([...Array.from(invited), ...chosenIds])).filter(
    (userId): userId is string =>
      Boolean(userId) && userId !== actorId && followers.get(userId)?.frequency !== NotificationFrequency.NONE
  );

  const found = await Promise.allSettled(
    userIds.map(async (userId) => {
      const identity: ParticipantIdentity = {
        uid: userId,
        email: null,
        displayName: null,
        isAnonymous: false,
        verified: true,
      };
      const [mayRead, isBlocked, settings] = await Promise.all([
        canAccessDocument(db, documentId, identity, document as DocumentVisibility),
        isUserBlocked(db, documentId, userId),
        db.collection(Collections.notificationSettings).doc(userId).get(),
      ]);
      if (!mayRead || isBlocked || !allowsEmail(settings.data() as NotificationSettings | undefined)) return null;

      return followers.get(userId) ?? saveFollowing(db, documentId, userId);
    })
  );

  // One person's failed read does not cost the others their email
  return found.flatMap((result) => {
    if (result.status === 'fulfilled') return result.value ?? [];
    logError(result.reason, { operation: 'researchMode.readFollower', documentId });

    return [];
  });
}
