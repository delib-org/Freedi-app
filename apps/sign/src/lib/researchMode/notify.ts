/** Tell the people who follow a Research Mode document what is new in it. */
import type { Firestore } from 'firebase-admin/firestore';
import {
  Collections,
  DialogicType,
  isDocumentQuestion,
  isResearchArgument,
  NotificationChannel,
  NotificationFrequency,
  NotificationQueueItem,
  NotificationQueueStatus,
  NotificationTriggerType,
  RESEARCH_DIGEST_PREFIX,
  RESEARCH_EMAIL_PREFIX,
  ResearchFollower,
  ResearchLink,
  researchFollowerId,
  ResearchPlace,
  SourceApp,
  Statement,
} from '@freedi/shared-types';
import { logError } from '@/lib/utils/errorHandling';
import { buildEmail, buildSection, emailLanguage, plainText, ResearchEvent } from './emailContent';
import { readFollowers } from './followers';

/** 08:00 in Israel in winter, 09:00 in summer. */
const DIGEST_HOUR_UTC = 6;
const DAY_MS = 24 * 60 * 60 * 1000;
/** Beyond these, a section is a heading and a link: a Firestore document holds 1 MiB. */
const MAX_FULL_SECTIONS = 20;
const MAX_SECTIONS = 300;

export function signBaseUrl(): string {
  return process.env.NEXT_PUBLIC_APP_URL || process.env.NEXT_PUBLIC_BASE_URL || 'https://sign.wizcol.com';
}

export function nextDigestAt(now: number): number {
  const today = new Date(now).setUTCHours(DIGEST_HOUR_UTC, 0, 0, 0);

  return today > now ? today : today + DAY_MS;
}

function emailKind(link: ResearchLink | undefined): Exclude<ResearchLink, ResearchLink.note> | undefined {
  return link === ResearchLink.note ? undefined : link;
}

function eventOf(place: ResearchPlace, created: Statement): { event: ResearchEvent; targetPath: string } {
  const { document, documentId, paragraph, wording, node, isCurrent } = place;
  if (created.researchFirstDocumentId) {
    const path = `/doc/${created.statementId}`;
    const event = { documentTitle: plainText(document.statement), currentText: null, isNewDocument: true, proposedText: plainText(created.statement), url: `${signBaseUrl()}${path}` };

    return { targetPath: path, event };
  }
  const isArgument = isResearchArgument(created);
  const { researchLink: link } = created;
  const param = !link ? 'argument' : link === 'question' ? 'question' : 'part';
  const target = new URLSearchParams(
    isArgument
      ? { [param]: created.statementId, ...(link && link !== 'question' && { wording: wording.statementId }) }
      : { paragraph: paragraph.statementId, wording: created.statementId }
  );
  const targetPath = `/doc/${documentId}?${target}`;
  const onWording = isCurrent ? null : wording.statement;

  return {
    targetPath,
    event: {
      documentTitle: plainText(document.statement),
      currentText: created.parentId === documentId ? null : plainText(paragraph.statement),
      ...(isDocumentQuestion(paragraph) && { isQuestionOfDocument: true }),
      proposedText: isArgument ? onWording : created.statement,
      ...(isArgument &&
        (created.dialecticType || link) && {
          argument: {
            text: created.statement,
            kind: emailKind(link) ?? (created.dialecticType === DialogicType.critique ? 'critique' : 'strengthen'),
            replyTo: isResearchArgument(node) ? node.statement : null,
            ...(created.researchSourceUrl && { sourceUrl: created.researchSourceUrl }),
          },
        }),
      url: `${signBaseUrl()}${targetPath}`,
    },
  };
}

function unsubscribeUrlOf({ documentId, userId, unsubscribeToken }: ResearchFollower): string {
  const query = new URLSearchParams({ f: researchFollowerId(documentId, userId), t: unsubscribeToken });

  return `${signBaseUrl()}/api/email/unsubscribe?${query}`;
}

async function queueFor(
  db: Firestore,
  follower: ResearchFollower,
  place: ResearchPlace,
  created: Statement,
  now: number
): Promise<void> {
  const { documentId, document } = place;
  const { event, targetPath } = eventOf(place, created);
  const { defaultLanguage } = (document as { signSettings?: { defaultLanguage?: string } }).signSettings ?? {};
  const language = emailLanguage(follower.language, defaultLanguage);
  const unsubscribeUrl = unsubscribeUrlOf(follower);
  const isDaily = follower.frequency === NotificationFrequency.DAILY;
  const deliverAt = isDaily ? nextDigestAt(now) : null;
  const queueItemId = isDaily
    ? `${RESEARCH_DIGEST_PREFIX}${documentId}_${follower.userId}_${deliverAt}`
    : `${RESEARCH_EMAIL_PREFIX}_${follower.userId}_${created.statementId}`;
  const ref = db.collection(Collections.notificationQueue).doc(queueItemId);

  await db.runTransaction(async (transaction) => {
    const stored = (await transaction.get(ref)).data() as NotificationQueueItem | undefined;
    if (stored && (!isDaily || stored.status !== NotificationQueueStatus.PENDING)) return;
    const earlier = stored?.emailSections ?? [];
    if (earlier.length >= MAX_SECTIONS) return;

    const section = buildSection(event, language, earlier.length >= MAX_FULL_SECTIONS);
    const { subject, html } = buildEmail(event.documentTitle, unsubscribeUrl, language, isDaily);
    const item: NotificationQueueItem = {
      queueItemId,
      userId: follower.userId,
      title: subject,
      body: event.documentTitle,
      emailHtml: html,
      unsubscribeUrl,
      channels: [NotificationChannel.EMAIL],
      sourceApp: SourceApp.SIGN,
      targetPath: isDaily ? `/doc/${documentId}` : targetPath,
      deliverAt,
      frequency: follower.frequency,
      triggerType: isDaily ? NotificationTriggerType.RESEARCH_DIGEST : NotificationTriggerType.RESEARCH_UPDATE,
      // Whether the person still belongs is checked on the document at delivery
      statementId: documentId,
      status: NotificationQueueStatus.PENDING,
      createdAt: stored?.createdAt ?? now,
      emailSections: [...earlier, { statementId: created.statementId, html: section }],
    };
    transaction.set(ref, item);
  });
}

/**
 * After a new wording or argument is stored. `place` is where it was added: the
 * paragraph or wording, or the argument it answers. Never throws: what was
 * written stays written, with or without an email.
 */
export async function notifyFollowers(db: Firestore, place: ResearchPlace, created: Statement): Promise<void> {
  try {
    const followers = await readFollowers(db, place.document, place.documentId, created.creatorId);
    const now = Date.now();
    const results = await Promise.allSettled(
      followers.map((follower) => queueFor(db, follower, place, created, now))
    );
    for (const result of results) {
      if (result.status === 'rejected') {
        logError(result.reason, { operation: 'researchMode.notifyFollower', documentId: place.documentId });
      }
    }
  } catch (error) {
    logError(error, { operation: 'researchMode.notifyFollowers', documentId: place.documentId });
  }
}
